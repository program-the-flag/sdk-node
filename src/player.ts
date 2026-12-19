import { ProgramTheFlagClient } from "./index.js";
import type { MatchConfig, MatchPhase, StateSnapshot, Vec2 } from "./types.js";

/** Reusable connection details for one team. Treat the credential as a secret. */
export interface ControllerGrant {
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** Secret key authorizing control of this team or practice arena. */
  credential: string;
  /** Server-relative WebSocket path to open with the issued controller credential. */
  controllerWebsocketPath: string;
}
/** A player's claim on a team slot together with the credentials to connect a bot. */
export interface Reservation extends ControllerGrant {
  /** Assigned side color in #RRGGBB format. */
  color: string;
  /** Display name shown to players. */
  name: string;
  /** Reservation identifier needed to resume or leave the slot. Resuming replaces it. */
  claimId: string;
}
/** Connection endpoints relative to the account client's server origin. */
export interface ArenaPaths {
  /** Server-relative WebSocket path for an authenticated owner. */
  hostWebsocketPath: string;
  /** Server-relative WebSocket path to open with the issued controller credential. */
  controllerWebsocketPath: string;
}
/** Practice key returned to the arena owner. */
export interface Credential {
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** Secret key authorizing control of this team or practice arena. */
  credential: string;
}
/** Host and controller connection details returned after creating a match. */
export interface CreatedMatch extends ArenaPaths {
  /** Controller grant for the host's account when creation included claimTeam. */
  playerTeam?: Reservation;
  /** Arena ID identifying the match, when assigned. */
  matchId: string;
  /** Browser path to the spectator view when viewing is available. */
  watchPath: string;
}
/** Host and player connection details returned after creating a practice arena. */
export interface CreatedPractice extends ArenaPaths {
  /** Reusable owner-only browser view for this specific practice arena. */
  watchPath: string;
  /** Identifier used to manage or end this owned arena. */
  arenaId: string;
  /** Secret key used to open this practice arena's player socket. */
  controllerCredential: string;
}
/** Recoverable arena metadata for the current account, including connection paths and key versions. */
export interface OwnedArena extends ArenaPaths {
  /** Identifier used to manage or end this owned arena. */
  arenaId: string;
  /** Arena category, either practice or match. */
  kind: "practice" | "match";
  /** Elapsed seconds since the arena was created. */
  ageSeconds: number;
  /** Current connection count reported for the arena. */
  connections: number;
  /** Whether the arena belongs to a tournament fixture. */
  tournament: boolean;
  /** Whether this practice uses a released tournament stage's fixed settings. */
  preset?: boolean;
  /** Curated exercise selected at creation. */
  presetId?: string;
  /** Browser path to the spectator view when viewing is available. */
  watchPath: string | null;
  /** Teams participating in this match or fixture. */
  teams: {
    /** Team identifier used in the arena or tournament. */
    teamId: string;
    /** Whether a controller key has been issued for this team slot. */
    hasCredential: boolean;
    /** Current reservation version required to reopen the team. */
    credentialVersion?: string;
  }[];
}
/** Team slot offered by the match listing. */
export interface ListedTeam {
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** Display name shown to players. */
  name: string;
  /** Team color used for rendering. */
  color: string;
}
/** Visible game listing with enrollment and spectator information. */
export interface Game {
  /** Identifier used to join or inspect this listed game. */
  gameId: string;
  /** Listing category, such as match. */
  gameType: string;
  /** Whether the game is public or password-protected. */
  visibility: "public" | "private";
  /** Player count reported for this listing. */
  players: number;
  /** Spectator count reported for this listing. */
  spectators: number;
  /** Browser path to the spectator view when viewing is available. */
  watchPath?: string;
  /** Browser path for entering the listed game when available. */
  joinPath?: string;
  /** Standalone match reservation details, including lobby phase, available slots and this account's own claim. */
  playerJoining?: {
    /** Built-in opponent on a public external versus CPU match. */
    cpuOpponent?: "cpu" | "cpu_advanced" | "cpu_xtreme";
    /** Built-in map ID of an automatic lobby. */
    mapId?: string;
    /** Number of units on each side in an automatic lobby. */
    unitsPerTeam?: number;
    /** Current simulation phase (lobby, running or paused). */
    phase: string;
    /** Team slots available to reserve in this lobby. */
    openTeams: ListedTeam[];
    /** This account's most recent expired automatic reservation, if any. */
    expiredClaimId?: string;
    /** This account's reservation, including the current claimId, when present. */
    ownTeam?: ListedTeam & {
      /** Reservation identifier needed to resume or leave the slot. Resuming replaces it. */
      claimId: string;
      /** Whether the reserved team's controller is connected. */
      connected: boolean;
      /** Whether the connected controller has signalled readiness. */
      ready: boolean;
      /** Time left to start an automatic CPU match, absent in hosted lobbies. */
      reservationRemainingMs?: number;
    };
  };
}
/** One current observation, including recovery guidance if attention is needed. */
export interface ControllerObservation {
  /** Current step or controller condition. */
  status: string;
  /** Rehearsal assignment A or B. */
  step?: string;
  /** Stable warning or failure code. */
  code?: string;
  /** Suggested recovery action. */
  action?: string;
  /** Seconds since the latest observation. */
  ageSeconds?: number;
  /** Consecutive rejected batches for this connection. */
  consecutiveRejections?: number;
}
/** Private observations for one tournament controller. */
export interface ControllerSummary {
  /** Registered team ID. */
  teamId: string;
  /** Registered name when returned in tournament detail. */
  name?: string;
  /** Historical registration check, independent of live health. */
  preflight?: ControllerObservation;
  /** Joined session and acknowledged readiness in the current lobby. */
  lobby?: "ready" | "connected" | "disconnected";
  /** Runner contact or gameplay evidence. */
  health?: ControllerObservation;
}
/** Current entrant's status, assignment and results. */
export interface Participation extends ControllerSummary {
  /** Private checks have no watch page. Older servers omit this field. */
  assignmentKind?: "official" | "preflight" | null;
  /** Whether two private checks are required for the draw. */
  preflightRequired?: boolean;
  /** Reason for a terminal status, including exclusion. */
  reason?: string | null;
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** Entrant's progress through waiting, playable, eliminated or complete. */
  status: "waiting" | "playable" | "eliminated" | "complete";
  /** Opaque assignment ID. Only official matches can be watched. */
  matchId: string | null;
  /** Winning team ID, or null until a champion is determined. */
  champion: string | null;
  /** Inclusive possible places, equal when settled. Null outside a full placement draw. */
  positions?: [number, number] | null;
  /** Fixture results returned for this entrant. */
  results: Fixture[];
}
/** Two teams' scheduled game, score and replay availability. */
export interface Fixture {
  /** Team IDs assigned to this fixture. */
  teams: string[];
  /** Winning team ID, or null until the result is decided. */
  winner: string | null;
  /** Recorded result method for a completed match. */
  decision?: "score" | "sudden_death" | "pickups" | "random" | "draw";
  /** Arena ID identifying the match, when assigned. */
  matchId: string | null;
  /** Match points by team, including flag captures and points for jailing the entire opposing roster. */
  scores: StateSnapshot["scores"] | null;
  /** Fixture start time as Unix seconds, or null before starting. */
  startedAtUnixSeconds: number | null;
  /** Fixture finish time as Unix seconds, or null before finishing. */
  finishedAtUnixSeconds: number | null;
  /** Whether a replay is available for the fixture. */
  hasReplay: boolean;
  /** Inclusive bracket range. A lower bound above one identifies a placement match. */
  positions?: [number, number];
  /** Group index for group-stage fixtures when assigned. */
  group?: number;
  /** Wave index grouping fixtures that play together. */
  wave?: number;
}
/** Map and rules for one tournament stage. */
export interface Stage {
  /** Display name shown to players. */
  name: string;
  /** Optional map definition describing the home side and its axis of symmetry. */
  map?: MatchConfig["map"] | null;
  /** Name of the map selected for this stage. */
  mapName?: string;
  /** Whether this stage selects the default map layout. */
  useDefaultMap?: boolean;
  /** Stage overrides for seed, tickRateHz, updateRateHz, maxInputRateHz, jailLockSeconds, jailbreakCooldownSeconds and roster. Use map to change the field or terrain. */
  settings?: Partial<Pick<MatchConfig, "seed" | "tickRateHz" | "updateRateHz" | "maxInputRateHz" | "jailLockSeconds" | "jailbreakCooldownSeconds" | "roster">>;
}
/** Registered entrant's stable team ID and display name. */
export interface TournamentTeam {
  /** Identifier of this entry, used in references to it. */
  id: string;
  /** Display name shown to players. */
  name: string;
}
/** Tournament configuration, bracket and progression state. */
export interface Tournament {
  /** Identifier of this entry, used in references to it. */
  id: string;
  /** Configuration used to create or describe the match or tournament. */
  config: {
    /** Display title of the tournament. */
    title?: string;
    /** Teams participating in this match or fixture. */
    teams: TournamentTeam[];
    /** Ordered stage definitions. */
    stages: Stage[];
  };
  /** Fixtures grouped by stage. Use the stage and fixture indices for organizer commands. */
  rounds: Fixture[][];
  /** Registration, draw, group and stage advancement state. */
  event: {
    /** Knockout policy after group play or the opening draw. */
    format?: "singleElimination" | "fullPlacement";
    /** Whether placement finals finish before the championship match. */
    standaloneGrandFinal?: boolean;
    /** Shared placement map and roster once disclosed. */
    placementPreset?: Stage;
    /** Placement geometry and roster. Timing and other simulation rules follow the stage. */
    resolvedPlacement?: MatchConfig;
    /** Inclusive range for each team ID in full placement, with equal bounds for final ranks. */
    positions?: Record<string, [number, number]>;
    /** Whether new entrants can register a team. */
    registrationOpen: boolean;
    /** Whether the organizer must explicitly release the next stage. */
    manualAdvancement: boolean;
    /** Next stage awaiting manual release, or null if none is pending. */
    pendingStage: number | null;
    /** Team IDs in the registration draw order. */
    drawOrder: string[];
    /** Team IDs assigned to each group. */
    groups: string[][];
    /** Team IDs in playoff seeding order. */
    playoffSeeds: string[];
  };
  /** Effective match configuration for each disclosed stage. */
  resolvedStages: MatchConfig[];
  /** Winning team ID, or null until a champion is determined. */
  champion: string | null;
  /** Archival time as Unix seconds, or null while active. */
  archivedAtUnixSeconds: number | null;
}
/** Bracket and live fixture information as visible to the requesting account. */
export interface TournamentDetail {
  /** Whether a pass is required before the draw. */
  preflightRequired?: boolean;
  /** All active teams for owners, the entrant’s team for players. */
  controllers?: ControllerSummary[];
  /** A private explanation for excluded players. */
  reason?: string;
  /** Bracket and progression data visible to this viewer. */
  tournament: Tournament;
  /** Display title of the tournament. */
  title: string;
  /** Whether the current account owns the tournament. */
  isOwner: boolean;
  /** Whether the tournament has password-protected access. */
  passwordRequired: boolean;
  /** Whether this request has a signed-in account session. */
  signedIn: boolean;
  /** Stage and fixture indices of the active wave, or null. */
  activeWave: {
    /** Zero-based tournament stage index. */
    stage: number;
    /** Zero-based fixture indices within this stage. */
    fixtures: number[];
  } | null;
  /** Registered team of the current account, or null before entry. */
  myTeam: TournamentTeam | null;
  /** Number of stages released to participants. */
  releasedStages: number;
  /** Server time in Unix seconds. */
  serverTime: number;
  /** Group standings, including standings points, total match points and score differential. */
  standings: {
    /** Team identifier used in the arena or tournament. */
    teamId: string;
    /** Number of fixtures played by the team. */
    played: number;
    /** Tournament standings points earned by the team. */
    points: number;
    /** Total match points scored across fixtures, including points for jailing the entire opposing roster. */
    captures: number;
    /** Match points scored minus match points conceded. */
    differential: number;
  }[][];
  /** Currently allocated fixtures with viewing paths, scores and phase. */
  liveFixtures: {
    /** Zero-based tournament stage index. */
    stage: number;
    /** Zero-based fixture index within its stage. */
    index: number;
    /** Browser path to the spectator view when viewing is available. */
    watchPath: string;
    /** Player count reported for this listing. */
    players: number;
    /** Assigned teams with a connected controller and acknowledged setup. Organizer only. */
    readyTeams?: number;
    /** Current simulation phase (lobby, running or paused). */
    phase: MatchPhase;
    /** Match points by team, including flag captures and points for jailing the entire opposing roster. */
    scores: StateSnapshot["scores"] | null;
    /** Official fixture clock, when available. */
    clock: {
      /** Scheduled end of the current period as Unix seconds. */
      endsAtUnixSeconds: number;
      /** Whether this fixture has entered overtime. */
      overtime: boolean;
    } | null;
  }[];
}
/** Visibility settings for a match or event. Private access requires a password. */
export type Access =
  | {
      /** Publicly listed access. */
      visibility: "public";
    }
  | {
      /** Access requires the configured password. */
      visibility: "private";
      /** Password required for private access. */
      password: string;
    };
/** Choose a full config or map/settings overrides. Combining both is rejected. */
export interface MatchSetup {
  /** Regulation minutes from 1 to 118. Defaults to five. Use zero for untimed play. */
  timeLimitMinutes?: number;
  /** Reserve an external team for the host before the lobby opens. */
  claimTeam?: Partial<Pick<Reservation, "name">>;
  /** Public visibility or private visibility with the required password. */
  access: Access;
  /** Configuration used to create or describe the match or tournament. */
  config?: MatchConfig;
  /** Optional map definition describing the home side and its axis of symmetry. */
  map?: MatchConfig["map"];
  /** Top-level match settings that override the defaults for this hosted match. */
  settings?: Partial<MatchConfig>;
}
/** Organizer's event creation request with stage definitions and access settings. */
export interface TournamentSetup {
  /** Event settings, including title, stage schedule and advancement policy. */
  event: {
    /** Display title of the tournament. */
    title: string;
    /** Ordered stage definitions. */
    stages: Stage[];
    /** Whether the organizer must explicitly release the next stage. */
    manualAdvancement?: boolean;
    /** Select fullPlacement for exact ranks. Omission retains single elimination. */
    format?: "singleElimination" | "fullPlacement";
    /** Play the grand final separately in full placement. Defaults to true and is enforced at 50 teams. */
    standaloneGrandFinal?: boolean;
    /** Shared placement map and roster, defaulting to 125 × 76 and ten units per team. Only roster may override settings. */
    placementPreset?: Omit<Stage, "settings"> & {
      /** Optional replacement roster for both sides. */
      settings?: Pick<NonNullable<Stage["settings"]>, "roster">;
    };
  };
  /** Public visibility or private visibility with the required password. */
  access: Access;
}
/** A built-in Practice exercise. */
export interface PracticeExercise {
  /** Stable presetId for createPractice. */
  id: string;
  /** Exercise display name. */
  name: string;
  /** Exercise objective. */
  description: string;
  /** Built-in field ID. */
  mapId: string;
  /** Runner count per active team. */
  runners: number;
  /** Starting side policy. */
  side: "left" | "random";
  /** Default opponent type. */
  opponent: "none" | "cpu";
  /** Fixed starting position in field coordinates, when the exercise specifies one. */
  start?: Vec2;
}

/** Choose at most one of presetId, mapId or preset. Omit all three for the scripted course. */
export interface PracticeSetup {
  /** Competitive maps, 1v1 and stage practice default to cpu. Omit for drills and solo exercises. */
  opponent?: "cpu" | "cpu_advanced" | "cpu_xtreme";
  /** Curated exercise ID from practicePresets. Omit mapId and tournament preset when set. */
  presetId?: string;
  /** ID of a built-in practice field. Omit for the scripted course or when using a stage preset. */
  mapId?: string;
  /** Optional released event stage and side to rehearse using its fixed settings. */
  preset?: {
    /** Tournament providing the released practice preset. */
    tournamentId: string;
    /** Zero-based tournament stage index. */
    stage: number;
    /** Use the shared placement preset after the first placement stage is released. */
    placement?: boolean;
    /** Zero-based side to rehearse on the preset map. */
    side: number;
  };
}
/** Server response for a blocked draw or start. */
export interface ReviewDetails {
  /** Machine-readable conflict type. */
  code?: string;
  /** Teams to review before confirming. */
  blockers?: ControllerBlocker[];
  /** Confirmation for the exact draw exclusions. */
  reviewToken?: string;
  /** Confirmation for the current unready teams. */
  overrideToken?: string;
}
/** A single team requiring organizer attention. */
export interface ControllerBlocker {
  /** Registered identifier. */
  teamId: string;
  /** Registered team name. */
  name: string;
  /** Why the controller is blocking this operation. */
  reason: string;
  /** Suggested recovery action. */
  action: string;
  /** Zero-based fixture index, for starts. */
  fixture?: number;
  /** Current arena identifier, for starts. */
  matchId?: string;
}
/** Explicitly confirm an exclusion after reviewing a blocked draw. */
export interface DrawConfirmation {
  /** Exactly the IDs named by the conflict. */
  excludeTeamIds: string[];
  /** Token from the same response. */
  reviewToken: string;
}
/** HTTP request rejected by the game service. Inspect status, code and the inherited message. */
export class ApiError extends Error {
  /** Create a service error with its HTTP status, stable code and diagnostic message. */
  constructor(
    /** HTTP status code of the failed request. */
    readonly status: number,
    /** Machine-readable server error code. */
    readonly code: string,
    message: string,
    /** Review the named blockers before sending a confirmation. */
    readonly details?: ReviewDetails,
  ) {
    super(message);
  }
}

/** Account client for discovery, hosting, team reservations and tournament entry. One instance retains one session in memory. */
export class PlayerClient {
  private readonly base: URL;
  private cookie = "";
  /** Called with the wait in seconds when match or Practice creation retries after a capacity rejection. */
  onCapacityRetry?: (seconds: number) => void;
  /** Create an account client for the given HTTPS origin (HTTP is supported on loopback). Defaults to the hosted game. */
  constructor(server = "https://programtheflag.dev") {
    this.base = new URL(server);
    if (
      this.base.username ||
      this.base.password ||
      !(
        this.base.protocol === "https:" ||
        (this.base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(this.base.hostname))
      )
    ) {
      throw new Error("Use HTTPS or a loopback development server");
    }
  }

  private url(path: string): URL {
    const url = new URL(path, this.base.origin);
    if (url.origin !== this.base.origin || url.username || url.password) throw new Error("Unexpected server origin");
    return url;
  }

  private ws(path: string): string {
    const url = this.url(path);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.href;
  }

  private headers(): Record<string, string> {
    return { Origin: this.base.origin, ...(this.cookie && { Cookie: this.cookie }) };
  }

  private async request<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
    const headers = new Headers({ ...this.headers(), ...extra });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const deadline = performance.now() + 30_000;
    const send = () => fetch(this.url("/api/v2/" + path), {
      method,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let res = await send();
    while (!res.ok) {
      const problem = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
      const seconds = Number(res.headers.get("Retry-After") ?? 5);
      if (method === "POST" && ["matches", "practice-arenas"].includes(path) && res.status === 503
          && problem.code === "cpu_capacity" && seconds > 0 && performance.now() + seconds * 1000 <= deadline) {
        this.onCapacityRetry?.(seconds);
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        if (performance.now() < deadline) {
          res = await send();
          continue;
        }
      }
      throw new ApiError(res.status, problem.code ?? "http_error", problem.message ?? `HTTP ${res.status}`, problem);
    }
    for (const value of res.headers.getSetCookie()) {
      const session = /^(__Host-ptf-session=([0-9a-f]{64}|));/.exec(value);
      if (session) this.cookie = session[2] ? session[1]! : "";
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  /** Create a host socket from an owned arena's hostWebsocketPath and the current account session. Connect it before sending host commands. */
  host(arena: Pick<ArenaPaths, "hostWebsocketPath">) {
    return new ProgramTheFlagClient({ role: "host", url: this.ws(arena.hostWebsocketPath), headers: this.headers() });
  }
  /** Create a team socket from a reservation or tournament grant containing controllerWebsocketPath, teamId and credential. */
  controller(grant: ControllerGrant) {
    return new ProgramTheFlagClient({
      url: this.ws(grant.controllerWebsocketPath),
      teamId: grant.teamId,
      credential: grant.credential,
    });
  }
  /** Create the player socket from a new practice arena's controllerWebsocketPath and controllerCredential, or supply a rotated grant with credential when resuming. */
  practiceController(arena: CreatedPractice): ProgramTheFlagClient;
  /** Resume an owned practice arena using the credential returned by rotatePracticeCredential. */
  practiceController(arena: ArenaPaths, grant: Credential): ProgramTheFlagClient;
  practiceController(arena: ArenaPaths & { controllerCredential?: string }, grant?: Credential) {
    const credential = grant?.credential ?? arena.controllerCredential;
    if (!credential) throw new Error("A practice controller credential is required");
    return new ProgramTheFlagClient({ role: "practice", url: this.ws(arena.controllerWebsocketPath), credential });
  }
  /** List lobbies where this account can reserve a team. Pass the gameId to joinMatch. The server assigns an open team. Use listGames to find existing reservations. */
  async joinableMatches() {
    return (await this.listGames()).filter(
      (game) =>
        game.gameType === "match" && game.playerJoining?.phase === "lobby" &&
        !game.playerJoining.ownTeam && game.playerJoining.openTeams.length > 0,
    );
  }
  /** Mint a single-use spectator URL for a match you own, reserved, or play in a live fixture. Share the entire URL including its fragment. An unused link expires after five minutes. */
  async watchLink(id: string) {
    const { path } = await this.request<{ path: string }>("POST", `matches/${seg(id)}/watch-link`);
    return this.url(path).href;
  }
  /** Read account status, including enabled, signedIn and eventOrganizer. Call before prompting for credentials. */
  account(): Promise<{
    /** Whether game account authentication is enabled on this server. */
    enabled: boolean;
    /** Whether this request has a signed-in account session. */
    signedIn: boolean;
    /** Whether the account can organize events on this server. */
    eventOrganizer: boolean;
  }> {
    return this.request("GET", `account`);
  }
  /** Register with email, password and beta code, and retain the new session in this client. Success has an empty response body. */
  signup(email: string, password: string, code: string): Promise<void> {
    return this.request("POST", `account/signup`, { email, password, code });
  }
  /** Sign in with email and password and retain the session in memory for subsequent account and host requests. Success has an empty response body. */
  login(email: string, password: string): Promise<void> {
    return this.request("POST", `account/login`, { email, password });
  }
  /** End the account session and clear its cookie. Success has an empty response body. */
  logout(): Promise<void> {
    return this.request("POST", `account/logout`);
  }
  /** List visible games with gameId, gameType, visibility, player and spectator counts, and available joining or viewing paths. */
  listGames(): Promise<Game[]> {
    return this.request("GET", `games`);
  }
  /** List arenas owned by this account with arenaId, kind, socket paths and team credential versions. Use these to resume hosting or reopen a team. */
  ownedArenas(): Promise<OwnedArena[]> {
    return this.request("GET", `arenas`);
  }
  /** Fetch the complete default match configuration, including field, teams, roster and rates. Use it as the starting configuration for a new match. */
  matchDefaults(): Promise<MatchConfig> {
    return this.request("GET", `matches/default-config`);
  }
  /** Host a match. Supply access plus either a full config or map/settings overrides. Include claimTeam to reserve an external team for this account and receive its playerTeam controller grant. Returns matchId, watchPath, hostWebsocketPath and controllerWebsocketPath. */
  createMatch(setup: MatchSetup): Promise<CreatedMatch> {
    return this.request("POST", `matches`, setup);
  }
  /** Close the match identified by matchId and release the owner's hosting slot. Success has an empty response body. */
  endMatch(id: string): Promise<void> {
    return this.request("DELETE", `matches/${seg(id)}`);
  }
  /** Reserve the first open external team in a match lobby using an optional display name and the private match password if required. Returns teamId, name, claimId, controllerWebsocketPath and credential. */
  joinMatch(id: string, options: {
    /** Optional team display name. */
    name?: string;
    /** Join password for a private match. */
    password?: string;
  } = {}): Promise<Reservation> {
    if (typeof options !== "object" || arguments.length > 2) throw new Error("Use joinMatch(id, { name, password }). The server assigns your team.");
    return this.request("POST", `matches/${seg(id)}/player-team`, options);
  }
  /** Get a terminal key for your disconnected team using its current claimId. This replaces any previous terminal key and preserves the original controller key. */
  connectTeam(id: string, claimId: string): Promise<Reservation> {
    return this.request("POST", `matches/${seg(id)}/player-team/connect`, { claimId });
  }
  /** Recover your reservation using the match ID and current claimId. Save the returned replacement claimId and credential for subsequent calls. */
  resumeTeam(id: string, claimId: string): Promise<Reservation> {
    return this.request("PUT", `matches/${seg(id)}/player-team`, { claimId });
  }
  /** Release your lobby reservation using the match ID and current claimId. Success has an empty response body. */
  leaveTeam(id: string, claimId: string): Promise<void> {
    return this.request("DELETE", `matches/${seg(id)}/player-team`, { claimId });
  }
  /** As owner of a lobby, reopen a team slot using its current credentialVersion. A stale version fails the precondition. Success has an empty response body. */
  reopenTeam(id: string, teamId: string, version: string): Promise<void> {
    return this.request(
      "DELETE",
      `matches/${seg(id)}/teams/${seg(teamId)}/reservation`,
      undefined,
      { "If-Match": `"${version}"` },
    );
  }
  /** List curated exercises for use with createPractice({ presetId }). */
  practicePresets(): Promise<PracticeExercise[]> {
    return this.request("GET", "practice-arenas/presets");
  }
  /** Create a practice lobby. Use presetId for an exercise. Use an empty object for the scripted course, mapId for a built-in field, or a released stage preset. The controller must signal readiness to start. Returns arenaId, hostWebsocketPath, controllerWebsocketPath and controllerCredential. */
  createPractice(setup: PracticeSetup): Promise<CreatedPractice> {
    return this.request("POST", `practice-arenas`, setup);
  }
  /** Close the practice arena identified by arenaId and release the owner's slot. Success has an empty response body. */
  endPractice(id: string): Promise<void> {
    return this.request("DELETE", `practice-arenas/${seg(id)}`);
  }
  /** Replace the owned practice arena's controller key. Pass the returned credential and the owned arena to the practice controller factory. */
  rotatePracticeCredential(id: string): Promise<Credential> {
    return this.request("PUT", `practice-arenas/${seg(id)}/controller-credential`);
  }
  /** List tournament summaries (id, title, visibility and registration state). Select the active or archived list and paginate with offset and limit. */
  listTournaments(
    archived = false,
    offset = 0,
    limit = 20,
  ): Promise<{
    /** Identifier of this entry, used in references to it. */
    id: string;
    /** Display title of the tournament. */
    title: string;
    /** Whether the game is public or password-protected. */
    visibility: string;
    /** Whether this event has been archived. */
    archived: boolean;
    /** Whether new entrants can register a team. */
    registrationOpen?: boolean;
  }[]> {
    return this.request("GET", `tournaments?archived=${archived}&offset=${offset}&limit=${limit}`);
  }
  /** Read the active tournament hosted by this account, or JSON null when there is none. */
  ownedTournament(): Promise<Tournament | null> {
    return this.request("GET", `tournament`);
  }
  /** As organizer, create an event with event.title, four entries in event.stages, optional event.manualAdvancement, event.format, event.standaloneGrandFinal, event.placementPreset and access settings. Returns the tournament, including id, config and rounds. */
  createTournament(setup: TournamentSetup): Promise<Tournament> {
    return this.request("POST", `tournament`, setup);
  }
  /** Read bracket detail including tournament, myTeam, standings, activeWave, releasedStages and liveFixtures. Supply an unlock grant when private access requires it. */
  tournament(id: string, grant?: string): Promise<TournamentDetail> {
    return this.request("GET", `tournaments/${seg(id)}`, undefined, grant ? { "X-PTF-Tournament-Grant": grant } : {});
  }
  /** As organizer, end and archive the tournament by ID. Success has an empty response body. */
  deleteTournament(id: string): Promise<void> {
    return this.request("DELETE", `tournaments/${seg(id)}`);
  }
  /** Exchange a private tournament password for a spectator/entry grant and its expiresInSeconds lifetime. */
  unlockTournament(id: string, password: string): Promise<{
    /** Temporary access token for a password-protected tournament. */
    grant: string;
    /** Remaining lifetime of the grant in seconds. */
    expiresInSeconds: number;
  }> {
    return this.request("POST", `tournaments/${seg(id)}/unlock`, { password });
  }
  /** Register your team while entry is open. Supply the unlock grant for private entry. Returns updated bracket detail including myTeam. */
  enterEvent(id: string, name: string, grant?: string): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/entry`, { name }, grant ? { "X-PTF-Tournament-Grant": grant } : {});
  }
  /** As organizer, release the pending zero-based stage in a manually advanced event. Returns updated bracket detail. */
  advanceStage(id: string, stage: number): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/stages/${stage}/advance`);
  }
  /** Issue a reusable controller grant for your entrant with teamId, credential and controllerWebsocketPath. Request replacement only to revoke a previously issued key. */
  tournamentCredential(id: string, replace = false): Promise<ControllerGrant> {
    return this.request("POST", `tournaments/${seg(id)}/credential`, { replace });
  }
  /** As organizer, close registration and draw the event groups. Returns updated bracket detail. */
  lockRegistration(id: string, confirmation?: DrawConfirmation): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/registration/lock`, confirmation);
  }
  /** As organizer, provision the next wave's fixture arenas using its zero-based stage and a fixture index from activeWave. Returns updated bracket detail. */
  prepareWave(id: string, stage: number, fixture: number): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/wave/prepare`, { stage, fixture });
  }
  /** As organizer, start the prepared wave using its zero-based stage and fixture index. Returns updated bracket detail. */
  startWave(id: string, stage: number, fixture: number, overrideToken?: string): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/wave/start`, { stage, fixture, overrideToken });
  }
  /** As organizer, request a retry for the specified zero-based stage and fixture index. Returns updated bracket detail. */
  retryEventFixture(id: string, stage: number, fixture: number): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/event/${stage}/${fixture}/retry`);
  }
  /** Read your entrant's teamId, status, current matchId (when assigned), results and champion. Use it to follow the same team across fixtures. */
  participation(id: string): Promise<Participation> {
    return this.request("GET", `tournaments/${seg(id)}/participation`);
  }
  /** Clear your pass and offer a fresh pair of rehearsal assignments during registration. */
  retryPreflight(id: string): Promise<TournamentDetail> {
    return this.request("POST", `tournaments/${seg(id)}/preflight/retry`);
  }
  /** Follow your entrant across fixtures until eliminated or complete. Install handlers on each new controller before connection. Returns the final participation state. Use options.signal to cancel, onProgress to observe changes and replace to revoke an existing key. */
  async runTournament(
    id: string,
    setup: (bot: ProgramTheFlagClient, fixture: Participation) => void,
    options: {
      /** Abort the tournament runner and close its current controller. */
      signal?: AbortSignal;
      /** Called with participation whenever the entrant's state changes. */
      onProgress?: (state: Participation) => void;
      /** Revoke an existing tournament controller key when issuing the new key. */
      replace?: boolean;
    } = {},
  ) {
    let bot: ProgramTheFlagClient | undefined;
    let current: string | null = null;
    let progress = "";
    let tournamentGrant: ControllerGrant | undefined;
    try {
      while (true) {
        options.signal?.throwIfAborted();
        let state: Participation;
        try {
          state = await this.request("GET", `tournaments/${seg(id)}/participation`, undefined, { "X-PTF-Runner": "1" });
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 503)) throw error;
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        const next = JSON.stringify(state, (key, value) => key === "ageSeconds" ? undefined : value);
        if (progress !== next) {
          options.onProgress?.(state);
          progress = next;
        }
        if (state.status === "eliminated" || state.status === "complete") return state;
        if (current !== state.matchId) {
          bot?.close();
          bot = undefined;
          current = state.matchId;
        }
        if (current && !bot) {
          try {
            const grant = tournamentGrant ??= await this.tournamentCredential(id, options.replace);
            bot = this.controller(grant);
            setup(bot, state);
          } catch (error) {
            if (!(error instanceof ApiError && [404, 503].includes(error.status))) throw error;
          }
        }
        if (bot && !bot.connected) {
          try {
            await bot.connect();
          } catch (error) {
            // The organizer may have retired this arena between polling and joining.
            if ((await this.participation(id)).matchId === current) {
              // WebSocket errors hide the HTTP status. Probe with the same grant.
              const grant = tournamentGrant!;
              const response = await fetch(this.url(grant.controllerWebsocketPath), {
                method: "HEAD", redirect: "error", signal: AbortSignal.timeout(10000),
                headers: { "X-PTF-Controller-Credential": grant.credential, "X-PTF-Team-Id": encodeURIComponent(grant.teamId) },
              });
              // A transiently busy socket can already be available again by HEAD.
              if (![204, 409, 410, 503].includes(response.status)) throw error;
            }
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } finally {
      bot?.close();
    }
  }
}
function seg(value: string) {
  if (!value || value === "." || value === "..") throw new Error("Invalid identifier");
  return encodeURIComponent(value);
}
