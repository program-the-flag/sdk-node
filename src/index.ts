export * from "./types.js";
export * from "./player.js";

import type {
  AckPayload,
  ConfigureTeamPayload,
  Envelope,
  GameEvent,
  MatchConfig,
  MatchResultPayload,
  PongPayload,
  ScoreBreakPayload,
  ServerError,
  StateSnapshot,
  UnitInput,
} from "./types.js";
import { parseServerError, parseServerMessage } from "./server-message.js";
import { ConnectionMetrics } from "./connection-metrics.js";
import { StateFrameDecoder } from "./state-frame.js";

const CONTROLLER_CREDENTIAL_HEADER = "X-PTF-Controller-Credential";
const CONTROLLER_TEAM_HEADER = "X-PTF-Team-Id";
const HANDSHAKE_TIMEOUT_MS = 5_000;
const KEYFRAME_RETRY_MS = 1_000;
const MAX_BUFFERED_BYTES = 128 * 1024;

/** Connection details issued for an external team on a hosted match. */
export interface ControllerClientOptions {
  /** WebSocket URL issued for this arena. */
  url: string;
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** Optional diagnostic name sent with the join message. */
  clientName?: string;
  /** Socket role selecting host, team controller or practice player permissions. */
  role?: "controller";
  /** Secret key authorizing control of this team or practice arena. */
  credential: string;
}

/** Connection details for the player on a private practice arena. */
export interface PracticeClientOptions {
  /** WebSocket URL issued for this arena. */
  url: string;
  /** Socket role selecting host, team controller or practice player permissions. */
  role: "practice";
  /** Practice selects the player team automatically. Omit this property. */
  teamId?: never;
  /** Optional diagnostic name sent with the join message. */
  clientName?: string;
  /** Secret key authorizing control of this team or practice arena. */
  credential: string;
}

/** Join information for an external controller, practice player or authenticated host. */
export type ClientOptions = ControllerClientOptions | PracticeClientOptions | {
  /** Socket role selecting host, team controller or practice player permissions. */
  role: "host";
  /** WebSocket URL issued for this arena. */
  url: string;
  /** Optional diagnostic name sent with the join message. */
  clientName?: string;
  /** Additional HTTP headers for the WebSocket handshake. */
  headers: Readonly<Record<string, string>>;
};

/** Options applied to one WebSocket handshake. */
export interface ConnectOptions {
  /** Request score countdown updates for this connection. */
  scoreBreaks?: boolean;
  /** Additional headers for this Node WebSocket handshake only. */
  headers?: Readonly<Record<string, string>>;
}

/** A command rejection or handshake error reported by the game server. Inspect details for the protocol code. */
export class ProtocolError extends Error {
  /** Wrap the structured error received from the game server. */
  constructor(
    /** Server rejection with code, message and recovery information. */
    public readonly details: ServerError,
  ) {
    super(`${details.code}: ${details.message}`);
    this.name = "ProtocolError";
  }
}

/** Local transport, protocol decoding or user callback failure. The underlying exception is available as cause when supplied. */
export class ClientError extends Error {
  /** Create a local failure with a category, diagnostic message and optional underlying cause. */
  constructor(
    /** Distinguishes socket I/O, invalid protocol data and exceptions in callbacks. */
    public readonly kind: "transport" | "protocol" | "callback",
    message: string,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = "ClientError";
  }
}

interface Attempt {
  socket: WebSocket;
  decoder: StateFrameDecoder;
  // Only hosted controllers can omit rows. A local invitation also has role "controller".
  ownedUnits?: Set<string>;
  sequence: number;
  latestTick: number;
  welcomed: boolean;
  keyframeRequestAt: number;
  setupSequence?: number;
  expectingConfigFrame?: boolean;
  reportedReady?: boolean;
  resetOrder?: "event-first" | "snapshot-first";
  metrics?: ConnectionMetrics;
  scoreBreaks: boolean;
  readySequence?: number;
  timer: ReturnType<typeof setTimeout>;
  resolve: () => void;
  reject: (error: unknown) => void;
}

/** Reusable WebSocket connection settings and callbacks for a team, practice player or host. Register handlers before connecting. */
export class ProgramTheFlagClient {
  /** Controlled team ID, "player" for practice, or an empty string for a host. */
  get teamId(): string { return this.assignedTeamId; }
  private assignedTeamId: string;
  /** Socket role selecting host, team controller or practice player permissions. */
  readonly role: "controller" | "practice" | "host";
  private readonly hostHeaders?: Readonly<Record<string, string>>;
  /** WebSocket URL issued for this arena. */
  readonly url: string;
  /** Optional diagnostic name sent with the join message. */
  readonly clientName: string;
  /** Issued controller key, or an empty string on a host connection. */
  readonly credential: string;
  /** Build a team configuration from the first lobby roster. The SDK sends readiness after the server acknowledges the configuration. */
  lobbySetup?: (snapshot: StateSnapshot) => ConfigureTeamPayload;
  /** Receive the authoritative match configuration, including roster, field and simulation rates. */
  onConfig?: (config: MatchConfig) => void;
  /** Receive the reconstructed state and its server tick. Use this callback to compute inputs for your own units during running play. */
  onSnapshot?: (snapshot: StateSnapshot, tick: number) => void;
  /** Receive a game event and its server tick, for example a tag, jailbreak or capture. */
  onEvent?: (event: GameEvent, tick: number) => void;
  /** Called after the server accepts lobby readiness. */
  onReady?: () => void;
  /** Receive the final result before a hosted match or tournament fixture closes. */
  onMatchResult?: (result: MatchResultPayload, tick: number) => void;
  /** Receive the accepted command sequence and server tick. For inputs, appliedTick is the earliest eligible tick. A newer batch from the same team can supersede the accepted inputs. */
  onAck?: (ack: AckPayload, tick: number) => void;
  /** Receive the echoed ping nonce and server tick. */
  onPong?: (pong: PongPayload, tick: number) => void;
  /** Receive countdown updates and their server tick when enabled at connection time. A null countdown clears the display. */
  onScoreBreak?: (scoreBreak: ScoreBreakPayload, tick: number) => void;
  /** Receive a server rejection. Inspect code, relatedSequence, fieldPath and recoverable to decide whether to correct and retry a command. */
  onError?: (error: ProtocolError) => void;
  /** Receive local transport, protocol or callback failures. Inspect the error category and cause. */
  onClientError?: (error: ClientError) => void;
  /** Receive notification when this connection attempt ends. Reconnect with valid credentials if play should continue. */
  onClose?: () => void;

  private attempt?: Attempt;

  /** Prepare a socket using role-specific connection options. Call connect after registering callbacks. */
  constructor(options: ClientOptions) {
    this.url = options.url;
    this.role = options.role ?? "controller";
    this.assignedTeamId = options.role === "host" ? "" : options.role === "practice" ? "player" : options.teamId;
    if (options.role === "host") this.hostHeaders = options.headers;
    this.clientName = options.clientName ?? (this.role === "practice" ? "node-practice" : "node-controller");
    this.credential = options.role === "host" ? "" : options.credential;
  }

  /** Create a Practice client for a browser that connects to your loopback listener. Register callbacks before starting the listener. */
  static localPractice(clientName = "node-practice"): ProgramTheFlagClient {
    return new ProgramTheFlagClient({ role: "practice", url: "", credential: "", clientName });
  }

  /** True after the server welcomes the connection and while the socket remains open. */
  get connected(): boolean {
    return this.attempt?.welcomed === true && this.attempt.socket.readyState === WebSocket.OPEN;
  }

  /** Open the socket and resolve after the server welcomes the join. A duplicate attempt, rejected join or five-second welcome timeout rejects the promise. */
  async connect({ headers, scoreBreaks = false }: ConnectOptions = {}): Promise<void> {
    if (this.attempt) throw new Error("client is already connecting or connected");
    let socket: WebSocket;
    try {
      // Node's built-in WebSocket supports a handshake options object; the DOM declaration does not.
      const NodeWebSocket = WebSocket as typeof WebSocket & {
        new(url: string, init: { headers: Headers; protocols: string[] }): WebSocket;
      };
      const handshakeHeaders = new Headers({ ...headers, ...this.hostHeaders });
      if (this.role !== "host") handshakeHeaders.set(CONTROLLER_CREDENTIAL_HEADER, this.credential);
      if (this.role === "controller") {
        handshakeHeaders.set(CONTROLLER_TEAM_HEADER, encodeURIComponent(this.teamId));
      } else {
        handshakeHeaders.delete(CONTROLLER_TEAM_HEADER);
      }
      const protocols = scoreBreaks ? ["ptf-score-break-v2"] : [];
      const url = new URL(this.url);
      url.searchParams.set("asymmetricMaps", "1");
      url.searchParams.set("stateFrame", "4");
      url.searchParams.set("diagonalJails", "1");
      if (this.role === "controller") {
        url.searchParams.set("connectionMetrics", "1");
        url.searchParams.set("matchResult", "1");
      }
      socket = new NodeWebSocket(url.href, { headers: handshakeHeaders, protocols });
    } catch (cause) {
      const error = new ClientError("transport", "could not open WebSocket", cause);
      this.report(error);
      throw error;
    }
    return this.attach(socket, { scoreBreaks });
  }

  /** Accept the authenticated inbound socket from the local Practice listener. */
  acceptLocalSocket(socket: WebSocket, teamId?: string): Promise<void> {
    const eligible = teamId ? this.role === "controller" && this.teamId === teamId : this.role === "practice";
    if (!eligible || this.attempt || socket.readyState !== WebSocket.OPEN) {
      throw new Error("Local Practice requires an idle practice client and an open socket");
    }
    return this.attach(socket, { local: true, scoreBreaks: true });
  }

  private attach(socket: WebSocket, { local = false, scoreBreaks }: { local?: boolean; scoreBreaks: boolean }): Promise<void> {
    socket.binaryType = "arraybuffer";

    return new Promise<void>((resolve, reject) => {
      const attempt: Attempt = {
        socket,
        decoder: new StateFrameDecoder(),
        ownedUnits: !local && this.role === "controller" ? new Set() : undefined,
        sequence: 0,
        latestTick: 0,
        welcomed: false,
        scoreBreaks,
        keyframeRequestAt: -Infinity,
        timer: setTimeout(() => this.finish(attempt, new ClientError("transport", "timed out waiting for welcome")), HANDSHAKE_TIMEOUT_MS),
        resolve,
        reject,
      };
      this.attempt = attempt;
      const join = () => {
        if (this.attempt !== attempt) return;
        try {
          if (local && this.role === "controller") socket.send("stateFrame=4");
          this.send(attempt, "join", {
            role: this.role,
            teamId: this.role === "controller" ? this.teamId : null,
            clientName: this.clientName,
            credential: local ? undefined : this.credential || undefined,
          });
        } catch (cause) {
          this.finish(attempt, new ClientError("transport", "could not send join", cause));
        }
      };
      if (socket.readyState === WebSocket.OPEN) join();
      else socket.addEventListener("open", join);
      socket.addEventListener("message", (event) => {
        if (this.attempt !== attempt || socket.readyState !== WebSocket.OPEN) return;
        try {
          this.receive(attempt, event.data);
        } catch (cause) {
          const error = cause instanceof ClientError ? cause : new ClientError("protocol", "invalid server message", cause);
          this.finish(attempt, error);
        }
      });
      socket.addEventListener("error", () => this.finish(attempt, new ClientError("transport", "WebSocket connection failed")));
      socket.addEventListener("close", (event) => {
        const error = attempt.welcomed && (event.code === 1000 || event.code === 1005) ? undefined
          : new ClientError("transport", `WebSocket closed (${event.code})${event.reason ? `: ${event.reason}` : ""}`);
        this.finish(attempt, error, false);
      });
    });
  }

  /** Send one replacement batch during running play, once per unit ID. Each axis must be finite and within [-1, 1].
   * In hosted matches and tournaments, the SDK automatically omits all-zero rows when every ID belongs to your current roster.
   * Accepted batches clear previous controls for omitted units. An all-neutral batch still sends an empty list.
   * Practice and unverified batches retain every row. Refresh active controls within 250 ms of simulation time and respect maxInputRateHz.
   */
  sendInputs(inputs: UnitInput[]): void {
    const attempt = this.connectedAttempt();
    const seen = new Set<string>();
    for (const input of inputs) {
      if (seen.has(input.unitId)) throw new Error(`duplicate unit '${input.unitId}'`);
      seen.add(input.unitId);
      for (const value of [input.forward, input.lateral, input.turn]) {
        if (!Number.isFinite(value) || value < -1 || value > 1) {
          throw new Error(`controls for '${input.unitId}' must be finite values in [-1, 1]`);
        }
      }
    }
    const roster = attempt.ownedUnits;
    if (roster && inputs.length <= roster.size && inputs.every(input => roster.has(input.unitId))) {
      inputs = inputs.filter(input => {
        if (input.forward !== 0 || input.lateral !== 0 || input.turn !== 0 || "toJSON" in input) return true;
        // JSON ignores inherited fields. Keep malformed rows for server validation.
        const keys = Object.keys(input);
        return keys.length !== 4 || !keys.includes("unitId") || !keys.includes("forward") ||
          !keys.includes("lateral") || !keys.includes("turn");
      });
    }
    this.send(attempt, "unit_inputs", { inputs });
  }

  /** Set your team's lobby display name and unit names, starting positions and headings. Omitted fields keep their current values. During a round-ending countdown only formation changes are allowed. */
  configureTeam(setup: ConfigureTeamPayload): void {
    this.send(this.connectedAttempt(), "configure_team", setup);
  }

  /** Set or clear your team's lobby readiness. In practice, setting true starts play, including after a reset. */
  setTeamReady(ready: boolean): void {
    this.send(this.connectedAttempt(), "set_team_ready", { ready });
  }

  /** As host, apply a complete match configuration in the lobby. Fetch the defaults before editing field, teams, roster or timing. */
  configureMatch(config: MatchConfig): void { this.hostCommand("configure_match", { config }); }
  /** As host, start a standard match from its lobby. Check team readiness first if desired. */
  startMatch(): void { this.hostCommand("start_match"); }
  /** As host, pause a running standard match and retain the current field state. */
  pauseMatch(): void { this.hostCommand("pause_match"); }
  /** As host, continue a paused standard match. */
  resumeMatch(): void { this.hostCommand("resume_match"); }
  /** As host, reset a standard match to its lobby, clearing scores and team readiness. */
  resetMatch(): void { this.hostCommand("reset_match"); }
  /** As practice host, reset the arena with the supplied radius, movement stats and flagSpeedMultiplier. Released-stage presets have fixed stats. */
  resetPractice(stats: import("./types.js").PracticeUnitStats): void { this.hostCommand("reset_practice", { stats }); }

  private hostCommand(type: string, payload: unknown = {}): void {
    if (this.role !== "host") throw new Error("a host connection is required");
    this.send(this.connectedAttempt(), type, payload);
  }

  /** Send a nonce to be echoed in a pong. Use the matching nonce to measure round-trip time. */
  ping(nonce = crypto.randomUUID()): void {
    this.send(this.connectedAttempt(), "ping", { nonce });
  }

  /** Close this connection and release its transport. A subsequent connection starts a new command sequence. */
  close(): void {
    const attempt = this.attempt;
    if (!attempt) return;
    if (!attempt.welcomed) {
      this.finish(attempt, new ClientError("transport", "connection attempt canceled"));
    } else {
      attempt.socket.close(1000, "client closed");
    }
  }

  private connectedAttempt(): Attempt {
    if (!this.attempt || !this.connected) throw new Error("client is not connected");
    return this.attempt;
  }

  private send(attempt: Attempt, type: string, payload: unknown): number {
    if (attempt.socket.readyState !== WebSocket.OPEN) throw new ClientError("transport", "WebSocket is not open");
    if (attempt.socket.bufferedAmount >= MAX_BUFFERED_BYTES) throw new ClientError("transport", "WebSocket send buffer is full");
    const sequence = attempt.sequence + 1;
    const message = JSON.stringify({
      type,
      sequence,
      tick: attempt.latestTick,
      payload,
    } satisfies Envelope);
    try {
      const sentAt = type === "unit_inputs" && attempt.metrics ? performance.now() : undefined;
      attempt.socket.send(message);
      if (sentAt !== undefined) attempt.metrics?.sent(sequence, sentAt);
      attempt.sequence = sequence;
      return sequence;
    } catch (cause) {
      throw new ClientError("transport", "could not send WebSocket message", cause);
    }
  }

  private reportMetrics(attempt: Attempt, now: number): void {
    const report = attempt.metrics?.takeReport(now);
    if (report && attempt.socket.bufferedAmount < MAX_BUFFERED_BYTES) {
      this.send(attempt, "connection_samples", report);
    }
  }

  private snapshot(attempt: Attempt, snapshot: StateSnapshot, tick: number, receivedAt: number, hasRoster = true): void {
    // Capture identities before exposing the snapshot to mutable user callbacks.
    if (hasRoster && attempt.ownedUnits) {
      attempt.ownedUnits.clear();
      for (const unit of snapshot.units) {
        if (unit?.teamId === this.teamId && typeof unit.id === "string" && unit.id.length) attempt.ownedUnits.add(unit.id);
      }
    }
    attempt.metrics?.snapshot(snapshot.phase === "running", receivedAt);
    this.reportMetrics(attempt, receivedAt);
    attempt.expectingConfigFrame = false;
    if (snapshot.phase !== "lobby") {
      attempt.resetOrder = undefined;
      attempt.setupSequence = undefined;
      attempt.readySequence = undefined;
    }
    else if (this.lobbySetup && attempt.setupSequence === undefined) {
      attempt.setupSequence = this.send(attempt, "configure_team", this.lobbySetup(snapshot));
      attempt.resetOrder = attempt.resetOrder === "event-first" ? undefined : "snapshot-first";
    }
    this.onSnapshot?.(snapshot, tick);
  }

  private receive(attempt: Attempt, data: unknown): void {
    const receivedAt = attempt.metrics ? performance.now() : 0;
    if (data instanceof ArrayBuffer) {
      if (!attempt.welcomed) throw new Error("state arrived before welcome");
      const decoded = attempt.decoder.decode(data);
      if (!decoded) {
        attempt.ownedUnits?.clear();
        const now = performance.now();
        if (now - attempt.keyframeRequestAt >= KEYFRAME_RETRY_MS) {
          this.send(attempt, "request_keyframe", {});
          attempt.keyframeRequestAt = now;
        }
        return;
      }
      attempt.keyframeRequestAt = -Infinity;
      if (!decoded.fresh) return;
      attempt.latestTick = decoded.tick;
      this.invoke(() => this.snapshot(attempt, decoded.snapshot, decoded.tick, receivedAt, decoded.keyframe));
      return;
    }
    if (typeof data !== "string") throw new Error("unexpected WebSocket message");
    const envelope = parseServerMessage(data, this.role === "controller");
    if (!attempt.welcomed && envelope.type !== "welcome" && envelope.type !== "error") {
      throw new Error("server message arrived before welcome");
    }
    switch (envelope.type) {
      case "welcome":
        if (attempt.welcomed || envelope.payload.role !== this.role) throw new Error("unexpected welcome");
        if (this.role === "practice") {
          const id = envelope.payload.teamId;
          if (typeof id !== "string" || !id) throw new Error("unexpected welcome");
          this.assignedTeamId = id;
        } else if (envelope.payload.teamId !== (this.role === "host" ? null : this.teamId)) {
          throw new Error("unexpected welcome");
        }
        attempt.latestTick = envelope.tick;
        attempt.welcomed = true;
        // The browser sends the same welcome through direct pairing and the terminal relay.
        if (this.role === "controller" && envelope.payload.connectionId === `local-bot:${this.teamId}`) {
          attempt.decoder = new StateFrameDecoder(true);
        }
        if (this.role === "controller" && envelope.payload.connectionMetrics === true) attempt.metrics = new ConnectionMetrics();
        clearTimeout(attempt.timer);
        attempt.resolve();
        break;
      case "match_result":
        this.invoke(() => this.onMatchResult?.(envelope.payload as unknown as MatchResultPayload, envelope.tick));
        break;
      case "match_config": {
        attempt.ownedUnits?.clear();
        const config = envelope.payload as unknown as MatchConfig;
        const ready = config.teamSetup?.[this.teamId]?.ready === true;
        if (attempt.reportedReady && !ready) {
          attempt.setupSequence = undefined;
          attempt.readySequence = undefined;
        }
        attempt.reportedReady = ready;
        attempt.expectingConfigFrame = true;
        attempt.metrics?.resetSnapshot();
        this.invoke(() => this.onConfig?.(config));
        break;
      }
      case "state_snapshot":
        attempt.latestTick = envelope.tick;
        this.invoke(() => this.snapshot(attempt, envelope.payload as unknown as StateSnapshot, envelope.tick, receivedAt));
        break;
      case "game_event":
        if (envelope.payload.kind === "match_reset") {
          // Local edits send config, reset, frame. A hosted reset can arrive after the frame and setup.
          if (attempt.expectingConfigFrame || attempt.resetOrder !== "snapshot-first") {
            attempt.setupSequence = undefined;
            attempt.readySequence = undefined;
            attempt.resetOrder = "event-first";
          } else {
            attempt.resetOrder = undefined;
          }
        }
        this.invoke(() => this.onEvent?.(envelope.payload as unknown as GameEvent, envelope.tick));
        break;
      case "ack":
        attempt.metrics?.ack(envelope.payload.acknowledgedSequence as number, receivedAt, envelope.payload.appliedTick != null);
        this.reportMetrics(attempt, receivedAt);
        if (attempt.setupSequence === envelope.payload.acknowledgedSequence) {
          attempt.readySequence = this.send(attempt, "set_team_ready", { ready: true });
        }
        if (attempt.readySequence === envelope.payload.acknowledgedSequence) this.invoke(() => this.onReady?.());
        this.invoke(() => this.onAck?.(envelope.payload as unknown as AckPayload, envelope.tick));
        break;
      case "pong":
        this.invoke(() => this.onPong?.(envelope.payload as unknown as PongPayload, envelope.tick));
        break;
      case "score_break":
        attempt.metrics?.countdown(envelope.payload.countdown !== null);
        if (!attempt.metrics || attempt.scoreBreaks) this.invoke(() => this.onScoreBreak?.(envelope.payload as unknown as ScoreBreakPayload, envelope.tick));
        break;
      case "error": {
        const error = new ProtocolError(parseServerError(envelope.payload));
        if (error.details.relatedSequence != null) attempt.metrics?.ack(error.details.relatedSequence, receivedAt, false);
        this.invoke(() => this.onError?.(error));
        if (!error.details.recoverable || !attempt.welcomed) this.finish(attempt, error);
        break;
      }
    }
  }

  private finish(attempt: Attempt, error?: Error, closeSocket = true): void {
    if (this.attempt !== attempt) return;
    this.attempt = undefined;
    clearTimeout(attempt.timer);
    if (closeSocket && attempt.socket.readyState < WebSocket.CLOSING) attempt.socket.close();
    if (!attempt.welcomed) attempt.reject(error ?? new Error("WebSocket closed before welcome"));
    if (error instanceof ClientError) this.report(error);
    this.invoke(() => this.onClose?.());
  }

  private invoke(callback: () => void): void {
    try {
      callback();
    } catch (cause) {
      this.report(cause instanceof ClientError ? cause : new ClientError("callback", "client callback threw", cause));
    }
  }

  private report(error: ClientError): void {
    try {
      this.onClientError?.(error);
    } catch {
      // An error observer cannot interrupt connection cleanup or recursively report itself.
    }
  }
}

export { runBot, type BotStrategy, type BotContext, type ResetReason } from "./runner.js";
