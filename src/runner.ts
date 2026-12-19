import { ProgramTheFlagClient, type ClientError, type ProtocolError } from "./index.js";
import type { ConfigureTeamPayload, MatchConfig, StateSnapshot, UnitInput } from "./types.js";

type Immutable<T> = T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

function freezeConfig(value: unknown): void {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeConfig(child);
    Object.freeze(value);
  }
}

/** Team assignment and simulation clock for this callback. */
export interface BotContext {
  /** Server tick for this snapshot or event. Lobby setup starts at zero. */
  readonly tick: number;
  /** Tick divided by tickRateHz. Pauses freeze time, while score breaks advance it. */
  readonly elapsedSeconds: number;
  /** Resolved configuration for this fixture, including mirrored terrain. */
  readonly config?: Immutable<MatchConfig>;
  /** Assigned team identifier. */
  readonly teamId: string;
  /** Requested display name. */
  readonly teamName: string;
}

/** A new match or fixture ("match"), or a field reset within the same match ("round"). */
export type ResetReason = "match" | "round";

/** The runner calls setup in the lobby and inputs only while running.
 * After play, onReset("match", context) precedes the next lobby setup.
 * A round reset calls onReset("round", context) without restarting the match clock or setup. */
export interface BotStrategy {
  /** Clear strategy memory for a new match or round. */
  onReset?(reason: ResetReason, context: BotContext): void;
  /** Configure the team in the lobby. */
  setup?(state: StateSnapshot, context: BotContext): ConfigureTeamPayload;
  /** Return inputs for a running snapshot. Calls may skip ticks. */
  inputs(state: StateSnapshot, context: BotContext): UnitInput[];
}

function status(event: string, scores?: number[]): void {
  console.log("PTF_STATUS " + JSON.stringify({ version: 1, event, scores }));
}

const wait = () => new Promise(resolve => setTimeout(resolve, 2000));

async function probe(url: URL, credential: string, teamId: string): Promise<number> {
  const target = new URL(url);
  target.protocol = url.protocol === "wss:" ? "https:" : "http:";
  const response = await fetch(target, {
    method: "HEAD",
    headers: { "X-PTF-Controller-Credential": credential, "X-PTF-Team-Id": encodeURIComponent(teamId) },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  return response.status;
}

type BotEnvironment = Readonly<Record<string, string | undefined>>;

async function play(strategy: BotStrategy, env: BotEnvironment): Promise<void> {
  const { PTF_URL, PTF_CREDENTIAL: credential = "", PTF_TEAM_ID } = env;
  const requestedName = env.PTF_TEAM_NAME?.trim();
  const local = env.PTF_LOCAL_INVITE;
  const role = local ? "controller" : env.PTF_ROLE;
  if ((!local && (!PTF_URL || !credential)) || (role !== "practice" && !PTF_TEAM_ID)) {
    throw new Error("Missing bot connection settings");
  }
  const url = new URL(local ? "ws://127.0.0.1" : PTF_URL!);
  const tournament = role === "tournament" || url.pathname.startsWith("/ws/v2/tournaments/");
  let retries = 0;
  // Keep the previous match across transport reconnects, just like the player's strategy.
  let previousTick: number | undefined;
  let lastRoundEvent = 0;
  while (true) {
    if (tournament) {
      let result: number;
      try { result = await probe(url, credential, PTF_TEAM_ID!); }
      catch (error) {
        if (retries++ >= 5) throw error;
        status("waiting");
        await wait();
        continue;
      }
      if (result === 410) { status("complete"); return; }
      if (result === 409 || result === 503) { status("waiting"); await wait(); continue; }
      if (result !== 204) throw new Error("Tournament controller rejected (HTTP " + result + ")");
    }
    const client = new ProgramTheFlagClient(role === "practice"
      ? { url: url.href, credential, role: "practice" }
      : { url: url.href, credential, teamId: PTF_TEAM_ID! });
    let team: Pick<BotContext, "teamId" | "teamName" | "config"> = {
      teamId: client.teamId, teamName: requestedName || "Player",
    };
    const atTick = (tick: number): BotContext => Object.freeze({
      ...team, tick, elapsedSeconds: team.config ? tick / team.config.tickRateHz : 0,
    });
    const resetMatch = (tick: number) => {
      previousTick = undefined;
      lastRoundEvent = 0;
      strategy.onReset?.("match", atTick(tick));
    };
    let firstSnapshot = true;
    let interval = 1;
    let inputPeriod = 0, nextInput = 0;
    let lastScore: string | undefined;
    let lastPhase: string | undefined;
    let lastTick = -Infinity;
    let failure: ClientError | ProtocolError | undefined;
    let completed = false;
    let finalScores: number[] | undefined;
    let resultTimeout: ReturnType<typeof setTimeout> | undefined;
    client.lobbySetup = state => {
      // The lobby can arrive before, after or without a match_reset event.
      if (previousTick !== undefined) resetMatch(0);
      return strategy.setup?.(state, atTick(0)) ?? { name: team.teamName };
    };
    client.onEvent = (event, tick) => {
      if (event.kind !== "round_reset" || event.eventId <= lastRoundEvent) return;
      lastRoundEvent = event.eventId;
      strategy.onReset?.("round", atTick(tick));
    };
    client.onConfig = config => {
      freezeConfig(config);
      const teamId = client.teamId;
      const teamName = requestedName || config.teamSetup?.[teamId]?.name || config.teams.find(t => t.id === teamId)?.name || team.teamName;
      team = { teamId, teamName, config };
      inputPeriod = 1000 / Math.max(1, config.maxInputRateHz ?? 1);
      interval = Math.ceil(config.tickRateHz / Math.max(1, config.maxInputRateHz ?? 1));
    };
    client.onReady = () => status("ready");
    client.onSnapshot = (state, tick) => {
      if (completed) return;
      // A new connection can join a later fixture already in progress.
      if (firstSnapshot && previousTick !== undefined && tick < previousTick) resetMatch(tick);
      firstSnapshot = false;
      if (state.phase !== "lobby") previousTick = tick;
      if (env.PTF_MATCH_SESSION && lastPhase !== state.phase) {
        console.log("PTF_STATUS " + JSON.stringify({ version: 1, event: "phase", phase: state.phase, teamName: team.teamName }));
        lastPhase = state.phase;
      }
      if (env.PTF_MATCH_SESSION || (env.PTF_MATCH_SECONDS && state.phase === "running")) {
        const score = JSON.stringify(state.scores);
        if (score !== lastScore) console.log("PTF_STATUS " + JSON.stringify({ version: 1, event: "score", scores: state.scores }));
        lastScore = score;
      }
      if (state.phase !== "running") { lastTick = -Infinity; return; }
      if (tick >= lastTick && tick - lastTick < interval) return;
      const now = performance.now();
      if (!local && !tournament && role !== "practice" && now < nextInput) return;
      const inputs = strategy.inputs(state, atTick(tick));
      if (inputs.length) {
        client.sendInputs(inputs);
        // Allow normal delivery jitter without spending accumulated idle time on a burst.
        nextInput = Math.max(nextInput + inputPeriod, now + inputPeriod * 0.75);
      }
      lastTick = tick;
    };
    const closed = new Promise<void>(resolve => { client.onClose = resolve; });
    if (!local && role !== "practice") client.onMatchResult = result => {
      finalScores = result.teams.map(team => team.score);
      completed = true;
      client.close();
    };
    client.onError = error => {
      // The final input may reach the server before it publishes match_result.
      if (!local && role !== "practice" && error.details.recoverable && error.details.code === "match_finished") {
        if (!completed) {
          completed = true;
          if (tournament) client.close();
          else resultTimeout = setTimeout(() => client.close(), 2000);
        }
        return;
      }
      if (error.details.code === "rate_limited") {
        nextInput = performance.now() + 2 * inputPeriod;
        return;
      }
      // An input sent from the last running snapshot can arrive after a reset.
      if (error.details.recoverable && error.details.code === "invalid_phase") return;
      failure = error;
      client.close();
    };
    client.onClientError = error => { failure ??= error; if (error.kind !== "transport") client.close(); };
    try {
      if (local) {
        const { listenLocalPractice } = await import("../bin/local-practice.mjs");
        const listener = await listenLocalPractice(client, { invite: local, origin: env.PTF_LOCAL_ORIGIN, teamId: PTF_TEAM_ID });
        await listener.connected;
      } else {
        await client.connect();
      }
      status("connected");
      await closed;
    } catch (error) {
      if (!tournament && retries === 0) throw error;
      if (retries++ >= 5) throw error;
      await wait();
      continue;
    } finally {
      clearTimeout(resultTimeout);
    }
    if (failure && (!("kind" in failure) || failure.kind !== "transport")) throw failure;
    if (completed && !tournament) { status("complete", finalScores); return; }
    status("disconnected");
    if (local) return;
    if (!tournament && ++retries >= 5) throw new Error("Controller disconnected repeatedly");
    if (tournament) retries = 0;
    await wait();
  }
}

/** Connect the strategy using the launcher environment and run until completion. */
export async function runBot(strategy: BotStrategy, env: BotEnvironment): Promise<void> {
  try { await play(strategy, env); }
  catch (error) { status("error"); throw error; }
}
