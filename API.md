# Node SDK API reference

Use `PlayerClient` to sign in and manage games. Use `ProgramTheFlagClient` to receive snapshots and send commands. Register callbacks before connecting. The server reports rejected HTTP requests through `ApiError`. Inspect its status and code. A socket send queues the command. Use `onAck` for accepted game commands, `onPong` for successful pings and `onError` for server rejections.

- [PlayerClient](#playerclient)
- [ProgramTheFlagClient](#programtheflagclient)
- [StateSnapshot](#statesnapshot)
- [UnitInput](#unitinput)
- [Access](#access)
- [AckPayload](#ackpayload)
- [ApiError](#apierror)
- [ArenaPaths](#arenapaths)
- [BotContext](#botcontext)
- [BotStrategy](#botstrategy)
- [ClientError](#clienterror)
- [ClientOptions](#clientoptions)
- [ConfigureTeamPayload](#configureteampayload)
- [ConnectOptions](#connectoptions)
- [ControllerBlocker](#controllerblocker)
- [ControllerClientOptions](#controllerclientoptions)
- [ControllerGrant](#controllergrant)
- [ControllerObservation](#controllerobservation)
- [ControllerSummary](#controllersummary)
- [CreatedMatch](#createdmatch)
- [CreatedPractice](#createdpractice)
- [Credential](#credential)
- [DrawConfirmation](#drawconfirmation)
- [Envelope](#envelope)
- [Fixture](#fixture)
- [FlagState](#flagstate)
- [Game](#game)
- [GameEvent](#gameevent)
- [ListedTeam](#listedteam)
- [listenLocalPractice](#listenlocalpractice)
- [MatchConfig](#matchconfig)
- [MatchPhase](#matchphase)
- [MatchResultPayload](#matchresultpayload)
- [MatchSetup](#matchsetup)
- [OwnedArena](#ownedarena)
- [Participation](#participation)
- [PongPayload](#pongpayload)
- [PracticeClientOptions](#practiceclientoptions)
- [PracticeExercise](#practiceexercise)
- [PracticeSetup](#practicesetup)
- [PracticeUnitStats](#practiceunitstats)
- [ProtocolError](#protocolerror)
- [Reservation](#reservation)
- [ResetReason](#resetreason)
- [ReviewDetails](#reviewdetails)
- [runBot](#runbot)
- [ScoreBreakPayload](#scorebreakpayload)
- [ServerError](#servererror)
- [Stage](#stage)
- [TeamConfig](#teamconfig)
- [TeamSetup](#teamsetup)
- [Tournament](#tournament)
- [TournamentDetail](#tournamentdetail)
- [TournamentSetup](#tournamentsetup)
- [TournamentTeam](#tournamentteam)
- [UnitSetup](#unitsetup)
- [UnitState](#unitstate)
- [Vec2](#vec2)

## PlayerClient

Account client for discovery, hosting, team reservations and tournament entry. One instance retains one session in memory.

### PlayerClient.onCapacityRetry

Called with the wait in seconds when match or Practice creation retries after a capacity rejection.

```ts
onCapacityRetry?: (seconds: number) => void;
```

### PlayerClient.constructor

Create an account client for the given HTTPS origin (HTTP is supported on loopback). Defaults to the hosted game.

```ts
constructor(server?: string);
```

### PlayerClient.host

Create a host socket from an owned arena's hostWebsocketPath and the current account session. Connect it before sending host commands.

```ts
host(arena: Pick<ArenaPaths, "hostWebsocketPath">): ProgramTheFlagClient;
```

[ArenaPaths](#arenapaths) · [ProgramTheFlagClient](#programtheflagclient)

### PlayerClient.controller

Create a team socket from a reservation or tournament grant containing controllerWebsocketPath, teamId and credential.

```ts
controller(grant: ControllerGrant): ProgramTheFlagClient;
```

[ControllerGrant](#controllergrant) · [ProgramTheFlagClient](#programtheflagclient)

### PlayerClient.practiceController

Create the player socket from a new practice arena's controllerWebsocketPath and controllerCredential, or supply a rotated grant with credential when resuming.

```ts
practiceController(arena: CreatedPractice): ProgramTheFlagClient;
```

[CreatedPractice](#createdpractice) · [ProgramTheFlagClient](#programtheflagclient)

### PlayerClient.practiceController

Resume an owned practice arena using the credential returned by rotatePracticeCredential.

```ts
practiceController(arena: ArenaPaths, grant: Credential): ProgramTheFlagClient;
```

[ArenaPaths](#arenapaths) · [Credential](#credential) · [ProgramTheFlagClient](#programtheflagclient)

### PlayerClient.joinableMatches

List lobbies where this account can reserve a team. Pass the gameId to joinMatch. The server assigns an open team. Use listGames to find existing reservations.

```ts
joinableMatches(): Promise<Game[]>;
```

[Game](#game)

### PlayerClient.watchLink

Mint a single-use spectator URL for a match you own, reserved, or play in a live fixture. Share the entire URL including its fragment. An unused link expires after five minutes.

```ts
watchLink(id: string): Promise<string>;
```

### PlayerClient.account

Read account status, including enabled, signedIn and eventOrganizer. Call before prompting for credentials.

```ts
account(): Promise<{
    enabled: boolean;
    signedIn: boolean;
    eventOrganizer: boolean;
}>;
```

| Field | Meaning |
| --- | --- |
| `enabled` | Whether game account authentication is enabled on this server. |
| `signedIn` | Whether this request has a signed-in account session. |
| `eventOrganizer` | Whether the account can organize events on this server. |

### PlayerClient.signup

Register with email, password and beta code, and retain the new session in this client. Success has an empty response body.

```ts
signup(email: string, password: string, code: string): Promise<void>;
```

### PlayerClient.login

Sign in with email and password and retain the session in memory for subsequent account and host requests. Success has an empty response body.

```ts
login(email: string, password: string): Promise<void>;
```

### PlayerClient.logout

End the account session and clear its cookie. Success has an empty response body.

```ts
logout(): Promise<void>;
```

### PlayerClient.listGames

List visible games with gameId, gameType, visibility, player and spectator counts, and available joining or viewing paths.

```ts
listGames(): Promise<Game[]>;
```

[Game](#game)

### PlayerClient.ownedArenas

List arenas owned by this account with arenaId, kind, socket paths and team credential versions. Use these to resume hosting or reopen a team.

```ts
ownedArenas(): Promise<OwnedArena[]>;
```

[OwnedArena](#ownedarena)

### PlayerClient.matchDefaults

Fetch the complete default match configuration, including field, teams, roster and rates. Use it as the starting configuration for a new match.

```ts
matchDefaults(): Promise<MatchConfig>;
```

[MatchConfig](#matchconfig)

### PlayerClient.createMatch

Host a match. Supply access plus either a full config or map/settings overrides. Include claimTeam to reserve an external team for this account and receive its playerTeam controller grant. Returns matchId, watchPath, hostWebsocketPath and controllerWebsocketPath.

```ts
createMatch(setup: MatchSetup): Promise<CreatedMatch>;
```

[MatchSetup](#matchsetup) · [CreatedMatch](#createdmatch)

### PlayerClient.endMatch

Close the match identified by matchId and release the owner's hosting slot. Success has an empty response body.

```ts
endMatch(id: string): Promise<void>;
```

### PlayerClient.joinMatch

Reserve the first open external team in a match lobby using an optional display name and the private match password if required. Returns teamId, name, claimId, controllerWebsocketPath and credential.

```ts
joinMatch(id: string, options?: {
    name?: string;
    password?: string;
}): Promise<Reservation>;
```

| Field | Meaning |
| --- | --- |
| `name` | Optional team display name. |
| `password` | Join password for a private match. |

[Reservation](#reservation)

### PlayerClient.connectTeam

Get a terminal key for your disconnected team using its current claimId. This replaces any previous terminal key and preserves the original controller key.

```ts
connectTeam(id: string, claimId: string): Promise<Reservation>;
```

[Reservation](#reservation)

### PlayerClient.resumeTeam

Recover your reservation using the match ID and current claimId. Save the returned replacement claimId and credential for subsequent calls.

```ts
resumeTeam(id: string, claimId: string): Promise<Reservation>;
```

[Reservation](#reservation)

### PlayerClient.leaveTeam

Release your lobby reservation using the match ID and current claimId. Success has an empty response body.

```ts
leaveTeam(id: string, claimId: string): Promise<void>;
```

### PlayerClient.reopenTeam

As owner of a lobby, reopen a team slot using its current credentialVersion. A stale version fails the precondition. Success has an empty response body.

```ts
reopenTeam(id: string, teamId: string, version: string): Promise<void>;
```

### PlayerClient.practicePresets

List curated exercises for use with createPractice({ presetId }).

```ts
practicePresets(): Promise<PracticeExercise[]>;
```

[PracticeExercise](#practiceexercise)

### PlayerClient.createPractice

Create a practice lobby. Use presetId for an exercise. Use an empty object for the scripted course, mapId for a built-in field, or a released stage preset. The controller must signal readiness to start. Returns arenaId, hostWebsocketPath, controllerWebsocketPath and controllerCredential.

```ts
createPractice(setup: PracticeSetup): Promise<CreatedPractice>;
```

[PracticeSetup](#practicesetup) · [CreatedPractice](#createdpractice)

### PlayerClient.endPractice

Close the practice arena identified by arenaId and release the owner's slot. Success has an empty response body.

```ts
endPractice(id: string): Promise<void>;
```

### PlayerClient.rotatePracticeCredential

Replace the owned practice arena's controller key. Pass the returned credential and the owned arena to the practice controller factory.

```ts
rotatePracticeCredential(id: string): Promise<Credential>;
```

[Credential](#credential)

### PlayerClient.listTournaments

List tournament summaries (id, title, visibility and registration state). Select the active or archived list and paginate with offset and limit.

```ts
listTournaments(archived?: boolean, offset?: number, limit?: number): Promise<{
    id: string;
    title: string;
    visibility: string;
    archived: boolean;
    registrationOpen?: boolean;
}[]>;
```

| Field | Meaning |
| --- | --- |
| `id` | Identifier of this entry, used in references to it. |
| `title` | Display title of the tournament. |
| `visibility` | Whether the game is public or password-protected. |
| `archived` | Whether this event has been archived. |
| `registrationOpen` | Whether new entrants can register a team. |

### PlayerClient.ownedTournament

Read the active tournament hosted by this account, or JSON null when there is none.

```ts
ownedTournament(): Promise<Tournament | null>;
```

[Tournament](#tournament)

### PlayerClient.createTournament

As organizer, create an event with event.title, four entries in event.stages, optional event.manualAdvancement, event.format, event.standaloneGrandFinal, event.placementPreset and access settings. Returns the tournament, including id, config and rounds.

```ts
createTournament(setup: TournamentSetup): Promise<Tournament>;
```

[TournamentSetup](#tournamentsetup) · [Tournament](#tournament)

### PlayerClient.tournament

Read bracket detail including tournament, myTeam, standings, activeWave, releasedStages and liveFixtures. Supply an unlock grant when private access requires it.

```ts
tournament(id: string, grant?: string): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.deleteTournament

As organizer, end and archive the tournament by ID. Success has an empty response body.

```ts
deleteTournament(id: string): Promise<void>;
```

### PlayerClient.unlockTournament

Exchange a private tournament password for a spectator/entry grant and its expiresInSeconds lifetime.

```ts
unlockTournament(id: string, password: string): Promise<{
    grant: string;
    expiresInSeconds: number;
}>;
```

| Field | Meaning |
| --- | --- |
| `grant` | Temporary access token for a password-protected tournament. |
| `expiresInSeconds` | Remaining lifetime of the grant in seconds. |

### PlayerClient.enterEvent

Register your team while entry is open. Supply the unlock grant for private entry. Returns updated bracket detail including myTeam.

```ts
enterEvent(id: string, name: string, grant?: string): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.advanceStage

As organizer, release the pending zero-based stage in a manually advanced event. Returns updated bracket detail.

```ts
advanceStage(id: string, stage: number): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.tournamentCredential

Issue a reusable controller grant for your entrant with teamId, credential and controllerWebsocketPath. Request replacement only to revoke a previously issued key.

```ts
tournamentCredential(id: string, replace?: boolean): Promise<ControllerGrant>;
```

[ControllerGrant](#controllergrant)

### PlayerClient.lockRegistration

As organizer, close registration and draw the event groups. Returns updated bracket detail.

```ts
lockRegistration(id: string, confirmation?: DrawConfirmation): Promise<TournamentDetail>;
```

[DrawConfirmation](#drawconfirmation) · [TournamentDetail](#tournamentdetail)

### PlayerClient.prepareWave

As organizer, provision the next wave's fixture arenas using its zero-based stage and a fixture index from activeWave. Returns updated bracket detail.

```ts
prepareWave(id: string, stage: number, fixture: number): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.startWave

As organizer, start the prepared wave using its zero-based stage and fixture index. Returns updated bracket detail.

```ts
startWave(id: string, stage: number, fixture: number, overrideToken?: string): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.retryEventFixture

As organizer, request a retry for the specified zero-based stage and fixture index. Returns updated bracket detail.

```ts
retryEventFixture(id: string, stage: number, fixture: number): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.participation

Read your entrant's teamId, status, current matchId (when assigned), results and champion. Use it to follow the same team across fixtures.

```ts
participation(id: string): Promise<Participation>;
```

[Participation](#participation)

### PlayerClient.retryPreflight

Clear your pass and offer a fresh pair of rehearsal assignments during registration.

```ts
retryPreflight(id: string): Promise<TournamentDetail>;
```

[TournamentDetail](#tournamentdetail)

### PlayerClient.runTournament

Follow your entrant across fixtures until eliminated or complete. Install handlers on each new controller before connection. Returns the final participation state. Use options.signal to cancel, onProgress to observe changes and replace to revoke an existing key.

```ts
runTournament(id: string, setup: (bot: ProgramTheFlagClient, fixture: Participation) => void, options?: {
    signal?: AbortSignal;
    onProgress?: (state: Participation) => void;
    replace?: boolean;
}): Promise<Participation>;
```

| Field | Meaning |
| --- | --- |
| `signal` | Abort the tournament runner and close its current controller. |
| `onProgress` | Called with participation whenever the entrant's state changes. |
| `replace` | Revoke an existing tournament controller key when issuing the new key. |

[ProgramTheFlagClient](#programtheflagclient) · [Participation](#participation)

## ProgramTheFlagClient

Reusable WebSocket connection settings and callbacks for a team, practice player or host. Register handlers before connecting.

### ProgramTheFlagClient.teamId

Controlled team ID, "player" for practice, or an empty string for a host.

```ts
get teamId(): string;
```

### ProgramTheFlagClient.role

Socket role selecting host, team controller or practice player permissions.

```ts
readonly role: "controller" | "practice" | "host";
```

### ProgramTheFlagClient.url

WebSocket URL issued for this arena.

```ts
readonly url: string;
```

### ProgramTheFlagClient.clientName

Optional diagnostic name sent with the join message.

```ts
readonly clientName: string;
```

### ProgramTheFlagClient.credential

Issued controller key, or an empty string on a host connection.

```ts
readonly credential: string;
```

### ProgramTheFlagClient.lobbySetup

Build a team configuration from the first lobby roster. The SDK sends readiness after the server acknowledges the configuration.

```ts
lobbySetup?: (snapshot: StateSnapshot) => ConfigureTeamPayload;
```

[StateSnapshot](#statesnapshot) · [ConfigureTeamPayload](#configureteampayload)

### ProgramTheFlagClient.onConfig

Receive the authoritative match configuration, including roster, field and simulation rates.

```ts
onConfig?: (config: MatchConfig) => void;
```

[MatchConfig](#matchconfig)

### ProgramTheFlagClient.onSnapshot

Receive the reconstructed state and its server tick. Use this callback to compute inputs for your own units during running play.

```ts
onSnapshot?: (snapshot: StateSnapshot, tick: number) => void;
```

[StateSnapshot](#statesnapshot)

### ProgramTheFlagClient.onEvent

Receive a game event and its server tick, for example a tag, jailbreak or capture.

```ts
onEvent?: (event: GameEvent, tick: number) => void;
```

[GameEvent](#gameevent)

### ProgramTheFlagClient.onReady

Called after the server accepts lobby readiness.

```ts
onReady?: () => void;
```

### ProgramTheFlagClient.onMatchResult

Receive the final result before a hosted match or tournament fixture closes.

```ts
onMatchResult?: (result: MatchResultPayload, tick: number) => void;
```

[MatchResultPayload](#matchresultpayload)

### ProgramTheFlagClient.onAck

Receive the accepted command sequence and server tick. For inputs, appliedTick is the earliest eligible tick. A newer batch from the same team can supersede the accepted inputs.

```ts
onAck?: (ack: AckPayload, tick: number) => void;
```

[AckPayload](#ackpayload)

### ProgramTheFlagClient.onPong

Receive the echoed ping nonce and server tick.

```ts
onPong?: (pong: PongPayload, tick: number) => void;
```

[PongPayload](#pongpayload)

### ProgramTheFlagClient.onScoreBreak

Receive countdown updates and their server tick when enabled at connection time. A null countdown clears the display.

```ts
onScoreBreak?: (scoreBreak: ScoreBreakPayload, tick: number) => void;
```

[ScoreBreakPayload](#scorebreakpayload)

### ProgramTheFlagClient.onError

Receive a server rejection. Inspect code, relatedSequence, fieldPath and recoverable to decide whether to correct and retry a command.

```ts
onError?: (error: ProtocolError) => void;
```

[ProtocolError](#protocolerror)

### ProgramTheFlagClient.onClientError

Receive local transport, protocol or callback failures. Inspect the error category and cause.

```ts
onClientError?: (error: ClientError) => void;
```

[ClientError](#clienterror)

### ProgramTheFlagClient.onClose

Receive notification when this connection attempt ends. Reconnect with valid credentials if play should continue.

```ts
onClose?: () => void;
```

### ProgramTheFlagClient.constructor

Prepare a socket using role-specific connection options. Call connect after registering callbacks.

```ts
constructor(options: ClientOptions);
```

[ClientOptions](#clientoptions)

### ProgramTheFlagClient.localPractice

Create a Practice client for a browser that connects to your loopback listener. Register callbacks before starting the listener.

```ts
static localPractice(clientName?: string): ProgramTheFlagClient;
```

### ProgramTheFlagClient.connected

True after the server welcomes the connection and while the socket remains open.

```ts
get connected(): boolean;
```

### ProgramTheFlagClient.connect

Open the socket and resolve after the server welcomes the join. A duplicate attempt, rejected join or five-second welcome timeout rejects the promise.

```ts
connect({ headers, scoreBreaks }?: ConnectOptions): Promise<void>;
```

[ConnectOptions](#connectoptions)

### ProgramTheFlagClient.acceptLocalSocket

Accept the authenticated inbound socket from the local Practice listener.

```ts
acceptLocalSocket(socket: WebSocket, teamId?: string): Promise<void>;
```

### ProgramTheFlagClient.sendInputs

Send one replacement batch during running play, once per unit ID. Each axis must be finite and within [-1, 1].
In hosted matches and tournaments, the SDK automatically omits all-zero rows when every ID belongs to your current roster.
Accepted batches clear previous controls for omitted units. An all-neutral batch still sends an empty list.
Practice and unverified batches retain every row. Refresh active controls within 250 ms of simulation time and respect maxInputRateHz.

```ts
sendInputs(inputs: UnitInput[]): void;
```

[UnitInput](#unitinput)

### ProgramTheFlagClient.configureTeam

Set your team's lobby display name and unit names, starting positions and headings. Omitted fields keep their current values. During a round-ending countdown only formation changes are allowed.

```ts
configureTeam(setup: ConfigureTeamPayload): void;
```

[ConfigureTeamPayload](#configureteampayload)

### ProgramTheFlagClient.setTeamReady

Set or clear your team's lobby readiness. In practice, setting true starts play, including after a reset.

```ts
setTeamReady(ready: boolean): void;
```

### ProgramTheFlagClient.configureMatch

As host, apply a complete match configuration in the lobby. Fetch the defaults before editing field, teams, roster or timing.

```ts
configureMatch(config: MatchConfig): void;
```

[MatchConfig](#matchconfig)

### ProgramTheFlagClient.startMatch

As host, start a standard match from its lobby. Check team readiness first if desired.

```ts
startMatch(): void;
```

### ProgramTheFlagClient.pauseMatch

As host, pause a running standard match and retain the current field state.

```ts
pauseMatch(): void;
```

### ProgramTheFlagClient.resumeMatch

As host, continue a paused standard match.

```ts
resumeMatch(): void;
```

### ProgramTheFlagClient.resetMatch

As host, reset a standard match to its lobby, clearing scores and team readiness.

```ts
resetMatch(): void;
```

### ProgramTheFlagClient.resetPractice

As practice host, reset the arena with the supplied radius, movement stats and flagSpeedMultiplier. Released-stage presets have fixed stats.

```ts
resetPractice(stats: import("./types.js").PracticeUnitStats): void;
```

[PracticeUnitStats](#practiceunitstats)

### ProgramTheFlagClient.ping

Send a nonce to be echoed in a pong. Use the matching nonce to measure round-trip time.

```ts
ping(nonce?: `${string}-${string}-${string}-${string}-${string}`): void;
```

### ProgramTheFlagClient.close

Close this connection and release its transport. A subsequent connection starts a new command sequence.

```ts
close(): void;
```

## StateSnapshot

Complete decoded game state at one server tick. Use team IDs to select your own units.

```ts
export interface StateSnapshot {
    jailbreakCooldownTicks: Record<string, number>;
    phase: MatchPhase;
    clock: {
        overtime: boolean;
        secondsRemaining: number;
    } | null;
    scores: Array<{
        teamId: string;
        score: number;
        flagPickups: number;
    }>;
    teams: Array<{
        teamId: string;
        controllerConnected: boolean;
        controllerConnectionId?: string | null;
        lastProcessedSequence?: number | null;
    }>;
    units: UnitState[];
    flags: FlagState[];
}
```

| Field | Meaning |
| --- | --- |
| `jailbreakCooldownTicks` | Remaining active ticks per cooling jail, keyed by its owning team ID. |
| `phase` | Current simulation phase (lobby, running or paused). |
| `clock` | Period and remaining whole seconds, or null during untimed play. |
| `clock.overtime` | True during sudden death. |
| `clock.secondsRemaining` | Whole seconds remaining in the current period, rounded up. |
| `scores` | Match points by team, including flag captures and points for jailing the entire opposing roster. |
| `scores.teamId` | Team identifier used in the arena or tournament. |
| `scores.score` | Number of points scored by the team. |
| `scores.flagPickups` | All successful steals this match, including repeat steals. |
| `teams` | Teams participating in this match or fixture. |
| `teams.teamId` | Team identifier used in the arena or tournament. |
| `teams.controllerConnected` | Whether a controller is connected to this team. |
| `teams.controllerConnectionId` | Active connection's ID, or null when disconnected. |
| `teams.lastProcessedSequence` | Latest processed controller sequence, or null before one is available. |
| `units` | Current state of every unit on the field, including jailed units. |
| `flags` | Current flag positions, carriers and capture status. |

[MatchPhase](#matchphase) · [UnitState](#unitstate) · [FlagState](#flagstate)

## UnitInput

Movement request for one unit during running play. Zero releases an axis.

```ts
export interface UnitInput {
    unitId: string;
    forward: number;
    lateral: number;
    turn: number;
}
```

| Field | Meaning |
| --- | --- |
| `unitId` | Identifier of the unit in the current roster. |
| `forward` | Longitudinal thrust in [-1, 1]. Positive accelerates along the facing direction and negative reverses. |
| `lateral` | Sideways thrust in [-1, 1]. Positive accelerates toward the unit's local right. |
| `turn` | Turning input in [-1, 1]. Positive rotates clockwise on screen. |

## Access

Visibility settings for a match or event. Private access requires a password.

```ts
export type Access = {
    visibility: "public";
} | {
    visibility: "private";
    password: string;
};
```

| Field | Meaning |
| --- | --- |
| `visibility` | Publicly listed access. |
| `visibility` | Access requires the configured password. |
| `password` | Password required for private access. |

## AckPayload

Server acceptance of a command, correlated with its connection-local sequence.

```ts
export interface AckPayload {
    acknowledgedSequence: number;
    appliedTick?: number | null;
}
```

| Field | Meaning |
| --- | --- |
| `acknowledgedSequence` | Client command sequence accepted by the server. |
| `appliedTick` | Earliest simulation tick eligible to use the accepted inputs. A newer batch from the same team can supersede them before that tick. Absent or null for other commands. |

## ApiError

HTTP request rejected by the game service. Inspect status, code and the inherited message.

### ApiError.status

HTTP status code of the failed request.

```ts
readonly status: number;
```

### ApiError.code

Machine-readable server error code.

```ts
readonly code: string;
```

### ApiError.details

Review the named blockers before sending a confirmation.

```ts
readonly details?: ReviewDetails | undefined;
```

[ReviewDetails](#reviewdetails)

### ApiError.constructor

Create a service error with its HTTP status, stable code and diagnostic message.

```ts
constructor(
status: number,
code: string, message: string,
details?: ReviewDetails | undefined);
```

[ReviewDetails](#reviewdetails)

## ArenaPaths

Connection endpoints relative to the account client's server origin.

```ts
export interface ArenaPaths {
    hostWebsocketPath: string;
    controllerWebsocketPath: string;
}
```

| Field | Meaning |
| --- | --- |
| `hostWebsocketPath` | Server-relative WebSocket path for an authenticated owner. |
| `controllerWebsocketPath` | Server-relative WebSocket path to open with the issued controller credential. |

## BotContext

Team assignment and simulation clock for this callback.

```ts
export interface BotContext {
    readonly tick: number;
    readonly elapsedSeconds: number;
    readonly config?: Immutable<MatchConfig>;
    readonly teamId: string;
    readonly teamName: string;
}
```

| Field | Meaning |
| --- | --- |
| `tick` | Server tick for this snapshot or event. Lobby setup starts at zero. |
| `elapsedSeconds` | Tick divided by tickRateHz. Pauses freeze time, while score breaks advance it. |
| `config` | Resolved configuration for this fixture, including mirrored terrain. |
| `teamId` | Assigned team identifier. |
| `teamName` | Requested display name. |

[MatchConfig](#matchconfig)

## BotStrategy

The runner calls setup in the lobby and inputs only while running.
After play, onReset("match", context) precedes the next lobby setup.
A round reset calls onReset("round", context) without restarting the match clock or setup.

```ts
export interface BotStrategy {
    onReset?(reason: ResetReason, context: BotContext): void;
    setup?(state: StateSnapshot, context: BotContext): ConfigureTeamPayload;
    inputs(state: StateSnapshot, context: BotContext): UnitInput[];
}
```

[ResetReason](#resetreason) · [BotContext](#botcontext) · [StateSnapshot](#statesnapshot) · [ConfigureTeamPayload](#configureteampayload) · [UnitInput](#unitinput)

## ClientError

Local transport, protocol decoding or user callback failure. The underlying exception is available as cause when supplied.

### ClientError.kind

Distinguishes socket I/O, invalid protocol data and exceptions in callbacks.

```ts
readonly kind: "transport" | "protocol" | "callback";
```

### ClientError.constructor

Create a local failure with a category, diagnostic message and optional underlying cause.

```ts
constructor(
kind: "transport" | "protocol" | "callback", message: string, cause?: unknown);
```

## ClientOptions

Join information for an external controller, practice player or authenticated host.

```ts
export type ClientOptions = ControllerClientOptions | PracticeClientOptions | {
    role: "host";
    url: string;
    clientName?: string;
    headers: Readonly<Record<string, string>>;
};
```

| Field | Meaning |
| --- | --- |
| `role` | Socket role selecting host, team controller or practice player permissions. |
| `url` | WebSocket URL issued for this arena. |
| `clientName` | Optional diagnostic name sent with the join message. |
| `headers` | Additional HTTP headers for the WebSocket handshake. |

[ControllerClientOptions](#controllerclientoptions) · [PracticeClientOptions](#practiceclientoptions)

## ConfigureTeamPayload

Partial setup for the connected team. Omitted properties keep their current values.

```ts
export interface ConfigureTeamPayload {
    name?: string;
    units?: UnitSetup[];
}
```

| Field | Meaning |
| --- | --- |
| `name` | Display name shown to players. |
| `units` | Optional unit overrides keyed by actual roster unit IDs. |

[UnitSetup](#unitsetup)

## ConnectOptions

Options applied to one WebSocket handshake.

```ts
export interface ConnectOptions {
    scoreBreaks?: boolean;
    headers?: Readonly<Record<string, string>>;
}
```

| Field | Meaning |
| --- | --- |
| `scoreBreaks` | Request score countdown updates for this connection. |
| `headers` | Additional headers for this Node WebSocket handshake only. |

## ControllerBlocker

A single team requiring organizer attention.

```ts
export interface ControllerBlocker {
    teamId: string;
    name: string;
    reason: string;
    action: string;
    fixture?: number;
    matchId?: string;
}
```

| Field | Meaning |
| --- | --- |
| `teamId` | Registered identifier. |
| `name` | Registered team name. |
| `reason` | Why the controller is blocking this operation. |
| `action` | Suggested recovery action. |
| `fixture` | Zero-based fixture index, for starts. |
| `matchId` | Current arena identifier, for starts. |

## ControllerClientOptions

Connection details issued for an external team on a hosted match.

```ts
export interface ControllerClientOptions {
    url: string;
    teamId: string;
    clientName?: string;
    role?: "controller";
    credential: string;
}
```

| Field | Meaning |
| --- | --- |
| `url` | WebSocket URL issued for this arena. |
| `teamId` | Team identifier used in the arena or tournament. |
| `clientName` | Optional diagnostic name sent with the join message. |
| `role` | Socket role selecting host, team controller or practice player permissions. |
| `credential` | Secret key authorizing control of this team or practice arena. |

## ControllerGrant

Reusable connection details for one team. Treat the credential as a secret.

```ts
export interface ControllerGrant {
    teamId: string;
    credential: string;
    controllerWebsocketPath: string;
}
```

| Field | Meaning |
| --- | --- |
| `teamId` | Team identifier used in the arena or tournament. |
| `credential` | Secret key authorizing control of this team or practice arena. |
| `controllerWebsocketPath` | Server-relative WebSocket path to open with the issued controller credential. |

## ControllerObservation

One current observation, including recovery guidance if attention is needed.

```ts
export interface ControllerObservation {
    status: string;
    step?: string;
    code?: string;
    action?: string;
    ageSeconds?: number;
    consecutiveRejections?: number;
}
```

| Field | Meaning |
| --- | --- |
| `status` | Current step or controller condition. |
| `step` | Rehearsal assignment A or B. |
| `code` | Stable warning or failure code. |
| `action` | Suggested recovery action. |
| `ageSeconds` | Seconds since the latest observation. |
| `consecutiveRejections` | Consecutive rejected batches for this connection. |

## ControllerSummary

Private observations for one tournament controller.

```ts
export interface ControllerSummary {
    teamId: string;
    name?: string;
    preflight?: ControllerObservation;
    lobby?: "ready" | "connected" | "disconnected";
    health?: ControllerObservation;
}
```

| Field | Meaning |
| --- | --- |
| `teamId` | Registered team ID. |
| `name` | Registered name when returned in tournament detail. |
| `preflight` | Historical registration check, independent of live health. |
| `lobby` | Joined session and acknowledged readiness in the current lobby. |
| `health` | Runner contact or gameplay evidence. |

[ControllerObservation](#controllerobservation)

## CreatedMatch

Host and controller connection details returned after creating a match.

```ts
export interface CreatedMatch extends ArenaPaths {
    playerTeam?: Reservation;
    matchId: string;
    watchPath: string;
}
```

| Field | Meaning |
| --- | --- |
| `playerTeam` | Controller grant for the host's account when creation included claimTeam. |
| `matchId` | Arena ID identifying the match, when assigned. |
| `watchPath` | Browser path to the spectator view when viewing is available. |

[ArenaPaths](#arenapaths) · [Reservation](#reservation)

## CreatedPractice

Host and player connection details returned after creating a practice arena.

```ts
export interface CreatedPractice extends ArenaPaths {
    watchPath: string;
    arenaId: string;
    controllerCredential: string;
}
```

| Field | Meaning |
| --- | --- |
| `watchPath` | Reusable owner-only browser view for this specific practice arena. |
| `arenaId` | Identifier used to manage or end this owned arena. |
| `controllerCredential` | Secret key used to open this practice arena's player socket. |

[ArenaPaths](#arenapaths)

## Credential

Practice key returned to the arena owner.

```ts
export interface Credential {
    teamId: string;
    credential: string;
}
```

| Field | Meaning |
| --- | --- |
| `teamId` | Team identifier used in the arena or tournament. |
| `credential` | Secret key authorizing control of this team or practice arena. |

## DrawConfirmation

Explicitly confirm an exclusion after reviewing a blocked draw.

```ts
export interface DrawConfirmation {
    excludeTeamIds: string[];
    reviewToken: string;
}
```

| Field | Meaning |
| --- | --- |
| `excludeTeamIds` | Exactly the IDs named by the conflict. |
| `reviewToken` | Token from the same response. |

## Envelope

Message wrapper carrying a sequence, tick and type-specific body.

```ts
export interface Envelope<T = unknown> {
    type: string;
    sequence: number;
    tick: number;
    payload: T;
}
```

| Field | Meaning |
| --- | --- |
| `type` | Protocol message discriminator selecting the payload shape. |
| `sequence` | Sender's per-connection sequence number. |
| `tick` | Authoritative simulation tick on server messages or latest observed tick on client commands. |
| `payload` | Data specific to the message type. |

## Fixture

Two teams' scheduled game, score and replay availability.

```ts
export interface Fixture {
    teams: string[];
    winner: string | null;
    decision?: "score" | "sudden_death" | "pickups" | "random" | "draw";
    matchId: string | null;
    scores: StateSnapshot["scores"] | null;
    startedAtUnixSeconds: number | null;
    finishedAtUnixSeconds: number | null;
    hasReplay: boolean;
    positions?: [number, number];
    group?: number;
    wave?: number;
}
```

| Field | Meaning |
| --- | --- |
| `teams` | Team IDs assigned to this fixture. |
| `winner` | Winning team ID, or null until the result is decided. |
| `decision` | Recorded result method for a completed match. |
| `matchId` | Arena ID identifying the match, when assigned. |
| `scores` | Match points by team, including flag captures and points for jailing the entire opposing roster. |
| `startedAtUnixSeconds` | Fixture start time as Unix seconds, or null before starting. |
| `finishedAtUnixSeconds` | Fixture finish time as Unix seconds, or null before finishing. |
| `hasReplay` | Whether a replay is available for the fixture. |
| `positions` | Inclusive bracket range. A lower bound above one identifies a placement match. |
| `group` | Group index for group-stage fixtures when assigned. |
| `wave` | Wave index grouping fixtures that play together. |

[StateSnapshot](#statesnapshot)

## FlagState

Current location, carrier and scoring state of one team's flag.

```ts
export interface FlagState {
    id: string;
    teamId: string;
    position: Vec2;
    carrierUnitId?: string | null;
    atBase: boolean;
    captured: boolean;
}
```

| Field | Meaning |
| --- | --- |
| `id` | Identifier of this entry, used in references to it. |
| `teamId` | Team identifier used in the arena or tournament. |
| `position` | World-space center in field units. |
| `carrierUnitId` | ID of the unit holding this flag, or null if it has no carrier. |
| `atBase` | Whether the flag is at its configured starting position. |
| `captured` | Whether the flag has been scored in the current round. |

[Vec2](#vec2)

## Game

Visible game listing with enrollment and spectator information.

```ts
export interface Game {
    gameId: string;
    gameType: string;
    visibility: "public" | "private";
    players: number;
    spectators: number;
    watchPath?: string;
    joinPath?: string;
    playerJoining?: {
        cpuOpponent?: "cpu" | "cpu_advanced" | "cpu_xtreme";
        mapId?: string;
        unitsPerTeam?: number;
        phase: string;
        openTeams: ListedTeam[];
        expiredClaimId?: string;
        ownTeam?: ListedTeam & {
            claimId: string;
            connected: boolean;
            ready: boolean;
            reservationRemainingMs?: number;
        };
    };
}
```

| Field | Meaning |
| --- | --- |
| `gameId` | Identifier used to join or inspect this listed game. |
| `gameType` | Listing category, such as match. |
| `visibility` | Whether the game is public or password-protected. |
| `players` | Player count reported for this listing. |
| `spectators` | Spectator count reported for this listing. |
| `watchPath` | Browser path to the spectator view when viewing is available. |
| `joinPath` | Browser path for entering the listed game when available. |
| `playerJoining` | Standalone match reservation details, including lobby phase, available slots and this account's own claim. |
| `playerJoining.cpuOpponent` | Built-in opponent on a public external versus CPU match. |
| `playerJoining.mapId` | Built-in map ID of an automatic lobby. |
| `playerJoining.unitsPerTeam` | Number of units on each side in an automatic lobby. |
| `playerJoining.phase` | Current simulation phase (lobby, running or paused). |
| `playerJoining.openTeams` | Team slots available to reserve in this lobby. |
| `playerJoining.expiredClaimId` | This account's most recent expired automatic reservation, if any. |
| `playerJoining.ownTeam` | This account's reservation, including the current claimId, when present. |
| `playerJoining.ownTeam.claimId` | Reservation identifier needed to resume or leave the slot. Resuming replaces it. |
| `playerJoining.ownTeam.connected` | Whether the reserved team's controller is connected. |
| `playerJoining.ownTeam.ready` | Whether the connected controller has signalled readiness. |
| `playerJoining.ownTeam.reservationRemainingMs` | Time left to start an automatic CPU match, absent in hosted lobbies. |

[ListedTeam](#listedteam)

## GameEvent

A discrete occurrence such as a tag, jailbreak or score. Participant fields depend on the event kind.

```ts
export interface GameEvent {
    rejailedCount?: number;
    eventId: number;
    kind: string;
    teamId?: string | null;
    unitId?: string | null;
    otherUnitId?: string | null;
    flagId?: string | null;
    position?: Vec2;
    message: string;
}
```

| Field | Meaning |
| --- | --- |
| `rejailedCount` | Free units caught at the end of a jailbreak cooldown. |
| `eventId` | Server-assigned identifier for this game event. |
| `kind` | Event discriminator, such as tagged, jailbreak or scored. |
| `teamId` | Team identifier used in the arena or tournament. |
| `unitId` | Identifier of the unit in the current roster. |
| `otherUnitId` | Other unit involved in the event, when applicable. |
| `flagId` | Flag involved in the event, when applicable. |
| `position` | World-space event location when supplied. |
| `message` | Human-readable description for display or diagnostics. |

[Vec2](#vec2)

## ListedTeam

Team slot offered by the match listing.

```ts
export interface ListedTeam {
    teamId: string;
    name: string;
    color: string;
}
```

| Field | Meaning |
| --- | --- |
| `teamId` | Team identifier used in the arena or tournament. |
| `name` | Display name shown to players. |
| `color` | Team color used for rendering. |

## listenLocalPractice

Import from `@program-the-flag/node-sdk/local-practice`. Listen on loopback for one trusted browser and accept a browser-issued team invitation or create a tutorial pairing code.

```ts
export function listenLocalPractice(
  client: { acceptLocalSocket(socket: WebSocket, teamId?: string): Promise<void> },
  options?: {
    origin?: string;
    invite?: string;
    teamId?: string;
  },
): Promise<{
  code: string;
  connected: Promise<void>;
  close(): void;
}>;
```

| Field | Meaning |
| --- | --- |
| `origin` | Exact trusted page origin. Defaults to https://programtheflag.dev. |
| `invite` | Browser-issued loopback invitation for a configured match. |
| `teamId` | Configured external team for this listener. |
| `code` | Single-use code to paste into the page. |
| `connected` | Resolves when the browser welcomes this bot. |

## MatchConfig

Authoritative simulation settings. Fetch match defaults for a complete base configuration before hosting.

```ts
export interface MatchConfig {
    seed: number;
    tickRateHz: number;
    updateRateHz: number;
    maxInputRateHz: number;
    jailLockSeconds?: number;
    jailbreakCooldownSeconds?: number;
    field: {
        width: number;
        height: number;
    };
    flagsPerTeam: number;
    teams: TeamConfig[];
    teamSetup?: Partial<Record<string, TeamSetup>>;
    roster: Array<{
        id: string;
        count: number;
        radius: number;
        topSpeed: number;
        forwardAcceleration: number;
        rearwardAcceleration: number;
        lateralAcceleration: number;
        angularAcceleration: number;
        flagSpeedMultiplier: number;
    }>;
    terrain: Array<{
        id: string;
        bounds: {
            x: number;
            y: number;
            width: number;
            height: number;
        };
        kind: "wall" | "grass" | "ice" | "lava" | "water";
        priority: number;
        effect?: {
            accelerationMultiplier: number;
            maxSpeedMultiplier: number;
            linearDamping: number;
            hazard: boolean;
        } | null;
    }>;
    map?: {
        version: 1;
        field: {
            width: number;
            height: number;
        };
        symmetryAxis: "vertical" | "horizontal";
        mirrorTerrain?: boolean;
        diagonalJails?: boolean;
        flagZoneRadius: number;
        home: {
            jail: {
                x: number;
                y: number;
                width: number;
                height: number;
            };
            flags: Array<{
                id: string;
                position: Vec2;
            }>;
        };
        terrain: Array<{
            id: string;
            bounds: {
                x: number;
                y: number;
                width: number;
                height: number;
            };
            kind: "wall" | "grass" | "ice" | "lava" | "water";
        }>;
    };
}
```

| Field | Meaning |
| --- | --- |
| `seed` | Seed used for deterministic match simulation. |
| `tickRateHz` | Simulation steps per second. |
| `updateRateHz` | Target state broadcasts per second. |
| `maxInputRateHz` | Maximum input batches per second per controller, across all its units. |
| `jailLockSeconds` | Seconds of active play after a tag or hazard before a prisoner can move or be rescued. |
| `jailbreakCooldownSeconds` | Seconds of active play after a rescue before this jail catches remaining units and reopens. Defaults to 15, minimum 1. |
| `field` | Resolved field dimensions in world units. A manually configured field can be up to 10,000 units on each axis. |
| `field.width` | Horizontal extent in field units. |
| `field.height` | Vertical extent in field units. |
| `flagsPerTeam` | Number of flags defended by each team. |
| `teams` | Teams participating in this match or fixture. |
| `teamSetup` | Lobby names, spawn overrides and readiness keyed by team ID. |
| `roster` | Unit archetypes and counts shared by every team. |
| `roster.id` | Identifier of this entry, used in references to it. |
| `roster.count` | Number of units of this archetype on each team. |
| `roster.radius` | Collision radius in field units. |
| `roster.topSpeed` | Maximum movement speed in field units per second before terrain and carrying modifiers. |
| `roster.forwardAcceleration` | Forward acceleration along the unit's facing, in field units per second squared. |
| `roster.rearwardAcceleration` | Reverse acceleration in field units per second squared. |
| `roster.lateralAcceleration` | Sideways acceleration in field units per second squared. |
| `roster.angularAcceleration` | Turning acceleration in radians per second squared. |
| `roster.flagSpeedMultiplier` | Factor applied to top speed while carrying a flag. |
| `terrain` | Terrain patches with geometry and surface properties. |
| `terrain.id` | Identifier of this entry, used in references to it. |
| `terrain.bounds` | Axis-aligned rectangle occupied by the feature, in field units. |
| `terrain.bounds.x` | Horizontal world coordinate or vector component, increasing to the right. |
| `terrain.bounds.y` | Vertical world coordinate or vector component, increasing downwards. |
| `terrain.bounds.width` | Horizontal extent in field units. |
| `terrain.bounds.height` | Vertical extent in field units. |
| `terrain.kind` | Surface category determining default movement or collision behavior. |
| `terrain.priority` | Higher values take precedence among overlapping terrain effects. |
| `terrain.effect` | Required for every non-wall patch in a resolved match configuration. Omit for walls. When expanding an authored map, the server fills in the effect from the surface kind. |
| `terrain.effect.accelerationMultiplier` | Factor applied to the unit's acceleration on this surface. |
| `terrain.effect.maxSpeedMultiplier` | Factor applied to the unit's top speed on this surface. |
| `terrain.effect.linearDamping` | Velocity damping coefficient on this surface, per second. |
| `terrain.effect.hazard` | Whether this surface returns carried flags and sends units to an opposing jail, chosen uniformly when there are multiple opponents. |
| `map` | Optional map definition describing the home side and its axis of symmetry. |
| `map.version` | Map data format version. |
| `map.field` | Authored map width and height, each from 1 to 9,000 world units. |
| `map.field.width` | Horizontal extent in field units. |
| `map.field.height` | Vertical extent in field units. |
| `map.symmetryAxis` | Axis used to mirror bases and mirrored terrain. |
| `map.mirrorTerrain` | Defaults to true. Set false to place each patch once using whole-field coordinates. The SDK requests authored layouts on hosted connections. Use the resolved `terrain` on any connection, even when `map` is absent. |
| `map.diagonalJails` | Rotate the opposing jail about the field center. Defaults to the map's mirror axis. |
| `map.flagZoneRadius` | Defender exclusion radius around each flag, in field units. |
| `map.home` | Jail and flag layout on the authored half of the map. |
| `map.home.jail` | Rectangle holding opponents jailed by tags or hazards. |
| `map.home.jail.x` | Horizontal world coordinate or vector component, increasing to the right. |
| `map.home.jail.y` | Vertical world coordinate or vector component, increasing downwards. |
| `map.home.jail.width` | Horizontal extent in field units. |
| `map.home.jail.height` | Vertical extent in field units. |
| `map.home.flags` | Flags and their positions on the field. |
| `map.home.flags.id` | Identifier of this entry, used in references to it. |
| `map.home.flags.position` | World-space center in field units. |
| `map.terrain` | Terrain patches with geometry and surface properties. |
| `map.terrain.id` | Identifier of this entry, used in references to it. |
| `map.terrain.bounds` | Axis-aligned rectangle occupied by the feature, in field units. |
| `map.terrain.bounds.x` | Horizontal world coordinate or vector component, increasing to the right. |
| `map.terrain.bounds.y` | Vertical world coordinate or vector component, increasing downwards. |
| `map.terrain.bounds.width` | Horizontal extent in field units. |
| `map.terrain.bounds.height` | Vertical extent in field units. |
| `map.terrain.kind` | Surface category determining default movement or collision behavior. |

[TeamConfig](#teamconfig) · [TeamSetup](#teamsetup) · [Vec2](#vec2)

## MatchPhase

Simulation lifecycle controlling when setup, movement and host commands are accepted.

```ts
export type MatchPhase = "lobby" | "running" | "paused";
```

## MatchResultPayload

Final score and outcome of a completed hosted match or fixture.

```ts
export interface MatchResultPayload {
    decision?: "score" | "sudden_death" | "pickups" | "random" | "draw";
    winner: string | null;
    teams: Array<{
        id: string;
        name: string;
        color: string;
        score: number;
        flagPickups: number;
    }>;
    tournament: {
        title: string;
        stageName?: string;
        bracketPath: string;
    } | null;
}
```

| Field | Meaning |
| --- | --- |
| `decision` | How the server resolved the match. |
| `winner` | Winning team ID, or null for a draw. |
| `teams` | Final scores and successful steals, in field order. |
| `teams.id` | Team identifier. |
| `teams.name` | Final display name. |
| `teams.color` | Team color in hexadecimal. |
| `teams.score` | Final points. |
| `teams.flagPickups` | Total successful flag pickups. |
| `tournament` | Bracket destination for a tournament fixture. |
| `tournament.title` | Tournament title. |
| `tournament.stageName` | Stage in the tournament bracket. |
| `tournament.bracketPath` | Relative link to the fixture. |

## MatchSetup

Choose a full config or map/settings overrides. Combining both is rejected.

```ts
export interface MatchSetup {
    timeLimitMinutes?: number;
    claimTeam?: Partial<Pick<Reservation, "name">>;
    access: Access;
    config?: MatchConfig;
    map?: MatchConfig["map"];
    settings?: Partial<MatchConfig>;
}
```

| Field | Meaning |
| --- | --- |
| `timeLimitMinutes` | Regulation minutes from 1 to 118. Defaults to five. Use zero for untimed play. |
| `claimTeam` | Reserve an external team for the host before the lobby opens. |
| `access` | Public visibility or private visibility with the required password. |
| `config` | Configuration used to create or describe the match or tournament. |
| `map` | Optional map definition describing the home side and its axis of symmetry. |
| `settings` | Top-level match settings that override the defaults for this hosted match. |

[Reservation](#reservation) · [Access](#access) · [MatchConfig](#matchconfig)

## OwnedArena

Recoverable arena metadata for the current account, including connection paths and key versions.

```ts
export interface OwnedArena extends ArenaPaths {
    arenaId: string;
    kind: "practice" | "match";
    ageSeconds: number;
    connections: number;
    tournament: boolean;
    preset?: boolean;
    presetId?: string;
    watchPath: string | null;
    teams: {
        teamId: string;
        hasCredential: boolean;
        credentialVersion?: string;
    }[];
}
```

| Field | Meaning |
| --- | --- |
| `arenaId` | Identifier used to manage or end this owned arena. |
| `kind` | Arena category, either practice or match. |
| `ageSeconds` | Elapsed seconds since the arena was created. |
| `connections` | Current connection count reported for the arena. |
| `tournament` | Whether the arena belongs to a tournament fixture. |
| `preset` | Whether this practice uses a released tournament stage's fixed settings. |
| `presetId` | Curated exercise selected at creation. |
| `watchPath` | Browser path to the spectator view when viewing is available. |
| `teams` | Teams participating in this match or fixture. |
| `teams.teamId` | Team identifier used in the arena or tournament. |
| `teams.hasCredential` | Whether a controller key has been issued for this team slot. |
| `teams.credentialVersion` | Current reservation version required to reopen the team. |

[ArenaPaths](#arenapaths)

## Participation

Current entrant's status, assignment and results.

```ts
export interface Participation extends ControllerSummary {
    assignmentKind?: "official" | "preflight" | null;
    preflightRequired?: boolean;
    reason?: string | null;
    teamId: string;
    status: "waiting" | "playable" | "eliminated" | "complete";
    matchId: string | null;
    champion: string | null;
    positions?: [number, number] | null;
    results: Fixture[];
}
```

| Field | Meaning |
| --- | --- |
| `assignmentKind` | Private checks have no watch page. Older servers omit this field. |
| `preflightRequired` | Whether two private checks are required for the draw. |
| `reason` | Reason for a terminal status, including exclusion. |
| `teamId` | Team identifier used in the arena or tournament. |
| `status` | Entrant's progress through waiting, playable, eliminated or complete. |
| `matchId` | Opaque assignment ID. Only official matches can be watched. |
| `champion` | Winning team ID, or null until a champion is determined. |
| `positions` | Inclusive possible places, equal when settled. Null outside a full placement draw. |
| `results` | Fixture results returned for this entrant. |

[ControllerSummary](#controllersummary) · [Fixture](#fixture)

## PongPayload

Reply to a ping carrying the caller's nonce.

```ts
export interface PongPayload {
    nonce: string;
}
```

| Field | Meaning |
| --- | --- |
| `nonce` | Correlation value sent by ping and echoed unchanged by pong. |

## PracticeClientOptions

Connection details for the player on a private practice arena.

```ts
export interface PracticeClientOptions {
    url: string;
    role: "practice";
    teamId?: never;
    clientName?: string;
    credential: string;
}
```

| Field | Meaning |
| --- | --- |
| `url` | WebSocket URL issued for this arena. |
| `role` | Socket role selecting host, team controller or practice player permissions. |
| `teamId` | Practice selects the player team automatically. Omit this property. |
| `clientName` | Optional diagnostic name sent with the join message. |
| `credential` | Secret key authorizing control of this team or practice arena. |

## PracticeExercise

A built-in Practice exercise.

```ts
export interface PracticeExercise {
    id: string;
    name: string;
    description: string;
    mapId: string;
    runners: number;
    side: "left" | "random";
    opponent: "none" | "cpu";
    start?: Vec2;
}
```

| Field | Meaning |
| --- | --- |
| `id` | Stable presetId for createPractice. |
| `name` | Exercise display name. |
| `description` | Exercise objective. |
| `mapId` | Built-in field ID. |
| `runners` | Runner count per active team. |
| `side` | Starting side policy. |
| `opponent` | Default opponent type. |
| `start` | Fixed starting position in field coordinates, when the exercise specifies one. |

[Vec2](#vec2)

## PracticeSetup

Choose at most one of presetId, mapId or preset. Omit all three for the scripted course.

```ts
export interface PracticeSetup {
    opponent?: "cpu" | "cpu_advanced" | "cpu_xtreme";
    presetId?: string;
    mapId?: string;
    preset?: {
        tournamentId: string;
        stage: number;
        placement?: boolean;
        side: number;
    };
}
```

| Field | Meaning |
| --- | --- |
| `opponent` | Competitive maps, 1v1 and stage practice default to cpu. Omit for drills and solo exercises. |
| `presetId` | Curated exercise ID from practicePresets. Omit mapId and tournament preset when set. |
| `mapId` | ID of a built-in practice field. Omit for the scripted course or when using a stage preset. |
| `preset` | Optional released event stage and side to rehearse using its fixed settings. |
| `preset.tournamentId` | Tournament providing the released practice preset. |
| `preset.stage` | Zero-based tournament stage index. |
| `preset.placement` | Use the shared placement preset after the first placement stage is released. |
| `preset.side` | Zero-based side to rehearse on the preset map. |

## PracticeUnitStats

Physical properties applied when a practice host resets a configurable arena.

```ts
export interface PracticeUnitStats {
    radius: number;
    topSpeed: number;
    forwardAcceleration: number;
    rearwardAcceleration: number;
    lateralAcceleration: number;
    angularAcceleration: number;
    flagSpeedMultiplier: number;
}
```

| Field | Meaning |
| --- | --- |
| `radius` | Collision radius in field units. |
| `topSpeed` | Maximum movement speed in field units per second before terrain and carrying modifiers. |
| `forwardAcceleration` | Forward acceleration along the unit's facing, in field units per second squared. |
| `rearwardAcceleration` | Reverse acceleration in field units per second squared. |
| `lateralAcceleration` | Sideways acceleration in field units per second squared. |
| `angularAcceleration` | Turning acceleration in radians per second squared. |
| `flagSpeedMultiplier` | Factor applied to top speed while carrying a flag. |

## ProtocolError

A command rejection or handshake error reported by the game server. Inspect details for the protocol code.

### ProtocolError.details

Server rejection with code, message and recovery information.

```ts
readonly details: ServerError;
```

[ServerError](#servererror)

### ProtocolError.constructor

Wrap the structured error received from the game server.

```ts
constructor(
details: ServerError);
```

[ServerError](#servererror)

## Reservation

A player's claim on a team slot together with the credentials to connect a bot.

```ts
export interface Reservation extends ControllerGrant {
    color: string;
    name: string;
    claimId: string;
}
```

| Field | Meaning |
| --- | --- |
| `color` | Assigned side color in #RRGGBB format. |
| `name` | Display name shown to players. |
| `claimId` | Reservation identifier needed to resume or leave the slot. Resuming replaces it. |

[ControllerGrant](#controllergrant)

## ResetReason

A new match or fixture ("match"), or a field reset within the same match ("round").

```ts
export type ResetReason = "match" | "round";
```

## ReviewDetails

Server response for a blocked draw or start.

```ts
export interface ReviewDetails {
    code?: string;
    blockers?: ControllerBlocker[];
    reviewToken?: string;
    overrideToken?: string;
}
```

| Field | Meaning |
| --- | --- |
| `code` | Machine-readable conflict type. |
| `blockers` | Teams to review before confirming. |
| `reviewToken` | Confirmation for the exact draw exclusions. |
| `overrideToken` | Confirmation for the current unready teams. |

[ControllerBlocker](#controllerblocker)

## runBot

Connect the strategy using the launcher environment and run until completion.

```ts
export declare function runBot(strategy: BotStrategy, env: BotEnvironment): Promise<void>;
```

[BotStrategy](#botstrategy)

## ScoreBreakPayload

Start, update or end of a score countdown. Request score breaks at connection time.

```ts
export interface ScoreBreakPayload {
    countdown: {
        teamIds: string[];
        secondsRemaining: number;
        resetsField: boolean;
    } | null;
}
```

| Field | Meaning |
| --- | --- |
| `countdown` | Current score break, or null when play can resume. |
| `countdown.teamIds` | IDs of teams that scored during this break. |
| `countdown.secondsRemaining` | Whole seconds remaining in the score break. |
| `countdown.resetsField` | Whether the break ends with units and flags reset for a new round. |

## ServerError

Structured server rejection, including whether the connection can continue.

```ts
export interface ServerError {
    code: string;
    message: string;
    fieldPath?: string | null;
    relatedSequence?: number | null;
    recoverable: boolean;
}
```

| Field | Meaning |
| --- | --- |
| `code` | Machine-readable server error code. |
| `message` | Human-readable description for display or diagnostics. |
| `fieldPath` | Optional path to the invalid request field. |
| `relatedSequence` | Rejected command's sequence when the server can identify it. |
| `recoverable` | Whether the connection can continue after this error. |

## Stage

Map and rules for one tournament stage.

```ts
export interface Stage {
    name: string;
    map?: MatchConfig["map"] | null;
    mapName?: string;
    useDefaultMap?: boolean;
    settings?: Partial<Pick<MatchConfig, "seed" | "tickRateHz" | "updateRateHz" | "maxInputRateHz" | "jailLockSeconds" | "jailbreakCooldownSeconds" | "roster">>;
}
```

| Field | Meaning |
| --- | --- |
| `name` | Display name shown to players. |
| `map` | Optional map definition describing the home side and its axis of symmetry. |
| `mapName` | Name of the map selected for this stage. |
| `useDefaultMap` | Whether this stage selects the default map layout. |
| `settings` | Stage overrides for seed, tickRateHz, updateRateHz, maxInputRateHz, jailLockSeconds, jailbreakCooldownSeconds and roster. Use map to change the field or terrain. |

[MatchConfig](#matchconfig)

## TeamConfig

One team's controller, home territory, jail and flag bases.

```ts
export interface TeamConfig {
    controllerType?: "external" | "cpu" | "cpu_advanced" | "cpu_xtreme";
    id: string;
    name: string;
    color: string;
    territory: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    jail: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    flags: Array<{
        id: string;
        position: Vec2;
        defenderExclusionRadius: number;
    }>;
}
```

| Field | Meaning |
| --- | --- |
| `controllerType` | Selects an external bot or the server CPU. The default is external. |
| `id` | Identifier of this entry, used in references to it. |
| `name` | Display name shown to players. |
| `color` | Team color used for rendering. |
| `territory` | Team's home rectangle, where its free units can tag opponents and return flags. |
| `territory.x` | Horizontal world coordinate or vector component, increasing to the right. |
| `territory.y` | Vertical world coordinate or vector component, increasing downwards. |
| `territory.width` | Horizontal extent in field units. |
| `territory.height` | Vertical extent in field units. |
| `jail` | Rectangle holding opponents jailed by tags or hazards. |
| `jail.x` | Horizontal world coordinate or vector component, increasing to the right. |
| `jail.y` | Vertical world coordinate or vector component, increasing downwards. |
| `jail.width` | Horizontal extent in field units. |
| `jail.height` | Vertical extent in field units. |
| `flags` | Flags and their positions on the field. |
| `flags.id` | Identifier of this entry, used in references to it. |
| `flags.position` | World-space center in field units. |
| `flags.defenderExclusionRadius` | Radius of the area around the flag that its defenders cannot enter, in field units. |

[Vec2](#vec2)

## TeamSetup

Current team setup and lobby readiness reported by the server.

```ts
export interface TeamSetup extends ConfigureTeamPayload {
    ready?: boolean;
}
```

| Field | Meaning |
| --- | --- |
| `ready` | Whether this team has signaled lobby readiness. |

[ConfigureTeamPayload](#configureteampayload)

## Tournament

Tournament configuration, bracket and progression state.

```ts
export interface Tournament {
    id: string;
    config: {
        title?: string;
        teams: TournamentTeam[];
        stages: Stage[];
    };
    rounds: Fixture[][];
    event: {
        format?: "singleElimination" | "fullPlacement";
        standaloneGrandFinal?: boolean;
        placementPreset?: Stage;
        resolvedPlacement?: MatchConfig;
        positions?: Record<string, [number, number]>;
        registrationOpen: boolean;
        manualAdvancement: boolean;
        pendingStage: number | null;
        drawOrder: string[];
        groups: string[][];
        playoffSeeds: string[];
    };
    resolvedStages: MatchConfig[];
    champion: string | null;
    archivedAtUnixSeconds: number | null;
}
```

| Field | Meaning |
| --- | --- |
| `id` | Identifier of this entry, used in references to it. |
| `config` | Configuration used to create or describe the match or tournament. |
| `config.title` | Display title of the tournament. |
| `config.teams` | Teams participating in this match or fixture. |
| `config.stages` | Ordered stage definitions. |
| `rounds` | Fixtures grouped by stage. Use the stage and fixture indices for organizer commands. |
| `event` | Registration, draw, group and stage advancement state. |
| `event.format` | Knockout policy after group play or the opening draw. |
| `event.standaloneGrandFinal` | Whether placement finals finish before the championship match. |
| `event.placementPreset` | Shared placement map and roster once disclosed. |
| `event.resolvedPlacement` | Placement geometry and roster. Timing and other simulation rules follow the stage. |
| `event.positions` | Inclusive range for each team ID in full placement, with equal bounds for final ranks. |
| `event.registrationOpen` | Whether new entrants can register a team. |
| `event.manualAdvancement` | Whether the organizer must explicitly release the next stage. |
| `event.pendingStage` | Next stage awaiting manual release, or null if none is pending. |
| `event.drawOrder` | Team IDs in the registration draw order. |
| `event.groups` | Team IDs assigned to each group. |
| `event.playoffSeeds` | Team IDs in playoff seeding order. |
| `resolvedStages` | Effective match configuration for each disclosed stage. |
| `champion` | Winning team ID, or null until a champion is determined. |
| `archivedAtUnixSeconds` | Archival time as Unix seconds, or null while active. |

[TournamentTeam](#tournamentteam) · [Stage](#stage) · [Fixture](#fixture) · [MatchConfig](#matchconfig)

## TournamentDetail

Bracket and live fixture information as visible to the requesting account.

```ts
export interface TournamentDetail {
    preflightRequired?: boolean;
    controllers?: ControllerSummary[];
    reason?: string;
    tournament: Tournament;
    title: string;
    isOwner: boolean;
    passwordRequired: boolean;
    signedIn: boolean;
    activeWave: {
        stage: number;
        fixtures: number[];
    } | null;
    myTeam: TournamentTeam | null;
    releasedStages: number;
    serverTime: number;
    standings: {
        teamId: string;
        played: number;
        points: number;
        captures: number;
        differential: number;
    }[][];
    liveFixtures: {
        stage: number;
        index: number;
        watchPath: string;
        players: number;
        readyTeams?: number;
        phase: MatchPhase;
        scores: StateSnapshot["scores"] | null;
        clock: {
            endsAtUnixSeconds: number;
            overtime: boolean;
        } | null;
    }[];
}
```

| Field | Meaning |
| --- | --- |
| `preflightRequired` | Whether a pass is required before the draw. |
| `controllers` | All active teams for owners, the entrant’s team for players. |
| `reason` | A private explanation for excluded players. |
| `tournament` | Bracket and progression data visible to this viewer. |
| `title` | Display title of the tournament. |
| `isOwner` | Whether the current account owns the tournament. |
| `passwordRequired` | Whether the tournament has password-protected access. |
| `signedIn` | Whether this request has a signed-in account session. |
| `activeWave` | Stage and fixture indices of the active wave, or null. |
| `activeWave.stage` | Zero-based tournament stage index. |
| `activeWave.fixtures` | Zero-based fixture indices within this stage. |
| `myTeam` | Registered team of the current account, or null before entry. |
| `releasedStages` | Number of stages released to participants. |
| `serverTime` | Server time in Unix seconds. |
| `standings` | Group standings, including standings points, total match points and score differential. |
| `standings.teamId` | Team identifier used in the arena or tournament. |
| `standings.played` | Number of fixtures played by the team. |
| `standings.points` | Tournament standings points earned by the team. |
| `standings.captures` | Total match points scored across fixtures, including points for jailing the entire opposing roster. |
| `standings.differential` | Match points scored minus match points conceded. |
| `liveFixtures` | Currently allocated fixtures with viewing paths, scores and phase. |
| `liveFixtures.stage` | Zero-based tournament stage index. |
| `liveFixtures.index` | Zero-based fixture index within its stage. |
| `liveFixtures.watchPath` | Browser path to the spectator view when viewing is available. |
| `liveFixtures.players` | Player count reported for this listing. |
| `liveFixtures.readyTeams` | Assigned teams with a connected controller and acknowledged setup. Organizer only. |
| `liveFixtures.phase` | Current simulation phase (lobby, running or paused). |
| `liveFixtures.scores` | Match points by team, including flag captures and points for jailing the entire opposing roster. |
| `liveFixtures.clock` | Official fixture clock, when available. |
| `liveFixtures.clock.endsAtUnixSeconds` | Scheduled end of the current period as Unix seconds. |
| `liveFixtures.clock.overtime` | Whether this fixture has entered overtime. |

[ControllerSummary](#controllersummary) · [Tournament](#tournament) · [TournamentTeam](#tournamentteam) · [MatchPhase](#matchphase) · [StateSnapshot](#statesnapshot)

## TournamentSetup

Organizer's event creation request with stage definitions and access settings.

```ts
export interface TournamentSetup {
    event: {
        title: string;
        stages: Stage[];
        manualAdvancement?: boolean;
        format?: "singleElimination" | "fullPlacement";
        standaloneGrandFinal?: boolean;
        placementPreset?: Omit<Stage, "settings"> & {
            settings?: Pick<NonNullable<Stage["settings"]>, "roster">;
        };
    };
    access: Access;
}
```

| Field | Meaning |
| --- | --- |
| `event` | Event settings, including title, stage schedule and advancement policy. |
| `event.title` | Display title of the tournament. |
| `event.stages` | Ordered stage definitions. |
| `event.manualAdvancement` | Whether the organizer must explicitly release the next stage. |
| `event.format` | Select fullPlacement for exact ranks. Omission retains single elimination. |
| `event.standaloneGrandFinal` | Play the grand final separately in full placement. Defaults to true and is enforced at 50 teams. |
| `event.placementPreset` | Shared placement map and roster, defaulting to 125 × 76 and ten units per team. Only roster may override settings. |
| `event.placementPreset.settings` | Optional replacement roster for both sides. |
| `access` | Public visibility or private visibility with the required password. |

[Stage](#stage) · [Access](#access)

## TournamentTeam

Registered entrant's stable team ID and display name.

```ts
export interface TournamentTeam {
    id: string;
    name: string;
}
```

| Field | Meaning |
| --- | --- |
| `id` | Identifier of this entry, used in references to it. |
| `name` | Display name shown to players. |

## UnitSetup

Optional name, starting position and heading overrides for one unit in the actual roster.

```ts
export interface UnitSetup {
    unitId: string;
    name?: string;
    startingPosition?: Vec2;
    startingRotation?: number;
}
```

| Field | Meaning |
| --- | --- |
| `unitId` | Identifier of the unit in the current roster. |
| `name` | Display name shown to players. |
| `startingPosition` | Optional world-space spawn center inside the team's territory. Omit to retain the current placement. |
| `startingRotation` | Optional spawn heading in radians, clockwise from the positive X axis. |

[Vec2](#vec2)

## UnitState

Position, movement and game status of a single unit at the snapshot tick.

```ts
export interface UnitState {
    id: string;
    teamId: string;
    archetypeId: string;
    position: Vec2;
    velocity: Vec2;
    rotation: number;
    angularVelocity: number;
    jailed: boolean;
    jailLocked: boolean;
    carryingFlagId?: string | null;
}
```

| Field | Meaning |
| --- | --- |
| `id` | Identifier of this entry, used in references to it. |
| `teamId` | Team identifier used in the arena or tournament. |
| `archetypeId` | Identifier of the matching entry in the configured roster. |
| `position` | World-space center in field units. |
| `velocity` | World-space velocity in field units per second. |
| `rotation` | Heading in radians. Zero faces right and positive angles turn clockwise on screen. |
| `angularVelocity` | Rotation rate in radians per second, positive clockwise on screen. |
| `jailed` | Whether the unit is currently imprisoned. |
| `jailLocked` | Whether the jail lock still prevents movement and rescue after a tag or hazard. |
| `carryingFlagId` | Carried flag's ID, or null when the unit carries none. |

[Vec2](#vec2)

## Vec2

Two-dimensional world coordinate or vector. The origin is at the top left of the field.

```ts
export interface Vec2 {
    x: number;
    y: number;
}
```

| Field | Meaning |
| --- | --- |
| `x` | Horizontal world coordinate or vector component, increasing to the right. |
| `y` | Vertical world coordinate or vector component, increasing downwards. |
