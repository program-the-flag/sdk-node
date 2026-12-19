# Program the Flag Node SDK

[Game reference](GAME.md) · [What do you want your bot to do?](GAME.md#what-do-you-want-your-bot-to-do)

Working with a coding agent? See [controller instructions](AGENTS.md) for `bot/controller.mjs`, offline checks and private Practice.

## Quickstart

With Node.js 22+ installed, run `npm ci` once. Run the following command from this checkout.

```sh
npm run play -- local --default
```

Your browser opens a 2v2 Local Practice match on Grass Field against the CPU. Allow local network access if prompted. Play starts automatically without signing in. [How to Play](https://programtheflag.dev/how-to-play.html) shows a first edit to `bot/controller.mjs`. Save, close the match tab and rerun the command to load changes.

## 1. Capture a flag in the browser demo

Open the [capture demo](https://programtheflag.dev/documentation.html#demo). On the **Browser** tab, paste the three JavaScript blocks into the console in order. To try the same demo from the SDK, select its tab and run the command below from the standalone checkout. Use Node.js 22 or newer and run `npm ci` once in the SDK checkout.

```sh
npm run how-to-play-demo
```

The command opens the demo in your default browser and pairs automatically. Allow local network access if prompted. If needed, choose **Connect manually** in the SDK tab and paste the pairing code from your terminal. The bot joins, signals ready, picks up the flag, brakes, turns, and accelerates home. The demo strategy lives in `bin/capture-controls.mjs`. When testing on another origin, use the command shown on that page.

## 2. Play your first match with the editable starter

The capture demo uses its own scripts. From this public SDK checkout, run `npm run play` to open the player menu. Choose **Local Practice** and allow local-network access in the browser if prompted. No account is required.

1. Select **Grass Field** (`grass_field`), two runners per team, Team 1 **External** and Team 2 **CPU**. Click **Apply settings** and check the roster and flags under **Applied settings**.
2. In the terminal, choose **Assign bot to …** and accept `bot/controller.mjs`.
3. When your team is ready, click **Start match** in the browser. Watch North and South sprint toward the flag. The carrier brakes and turns before heading home.

## 3. Edit your bot and test it offline

Follow [Build your bot](https://programtheflag.dev/documentation.html#bot) to change only `returnWithFlag` in `bot/controller.mjs`. Save, click **Reset match** in the browser, choose **Restart …** in the terminal, then wait for **Ready** with a new connection number and start the match again. Compare the carrier’s running turn with the original stop. The lesson includes the original function to undo the edit.

After editing your strategy, run `npm run play -- bot test` or choose **Bots → Test my bot**. The [offline check](PLAYER_GUIDE.md#test-your-bot) runs the actual controller through a match and tournament, including resets, disconnects and a new roster. Append the path to a trusted `bot.toml` to test a separate project.

## 4. Practice and compete

Run `npm run practice` to start hosted Practice on Grass Field with your edited bot. The CLI uses your active profile or `PTF_SERVER_URL` and prompts for sign-in when needed.

In the player menu, choose **Play against CPU** for a default match with a live score and clock, or **Practice with this bot** to choose a scripted course, built-in map, or released tournament preset. Sign in, review your controller and roster, then start Practice. Choose **Watch in browser** to see it run.

Already reserved a team in Games? In the player menu, check the server under **Profiles** (6), then press **4** for **Matches**. Sign in with the same account and select **Connect bot** for your match and team. Press Enter to start the bot. Your browser key stays valid.

In **Practice**, choose **Obstacle Course** or **1v1**, then **Start locally** or **Start online**. See [Practice exercises](PLAYER_GUIDE.md#practice-exercises). Run `npm run practice -- list` for IDs, `npm run practice -- --preset 1v1` for hosted play or `npm run play -- local --preset obstacle-course` for browser-hosted play. The player API exposes `practicePresets()`. Supply the chosen ID as `presetId` when creating Practice.

For an official tournament, run `npm run tournament -- join TOURNAMENT_ID` from this checkout. For first registration, add `--team "Night Owls"` or save a default team name in **Profiles**. The command builds your edited starter, registers or resumes your team, and waits for fixtures. For headless sign-in or a team key already issued by the website, see the [tournament launch instructions](PLAYER_GUIDE.md#enter-or-resume-from-a-terminal).

Your starter receives each fixture's resolved terrain and roster through `context.config`. Use the current unit radius for wall clearance when planning a route. [Read the fixture map](BOT_CONTRACT.md#read-the-fixture-map).

[Browse the Node.js API reference](API.md). It lists the package exports, method signatures, callback payloads and fields. The same comments appear in JavaScript and TypeScript editors. From a standalone checkout, run `npm ci && npm run docs` to regenerate it.

### Controller lifecycle

The runner calls optional `setup(state, context)` in the lobby and `inputs(state, context)` only during play. Pausing stops inputs until play resumes. Each callback receives `context.tick` and `context.elapsedSeconds` (server tick divided by the configured tick rate). The simulation clock pauses with the match and advances through score breaks. Input callbacks can skip ticks.

The runner freezes each callback's context. Store strategy memory separately. If your TypeScript tests construct a `BotContext`, include `tick: 0, elapsedSeconds: 0` for the lobby or the simulated values for play.

After play, the next lobby triggers `onReset("match", context)` before setup, with the clock at zero. If a reconnect skips the lobby and the tick went backwards, the hook runs with the new snapshot's time. Initial setup and reconnecting to the same running game need no reset. A field reset during play triggers `onReset("round", context)` at the round event's tick. Scoring without a field reset leaves strategy memory alone.

To wait three simulation seconds at kickoff, add `elapsedSeconds` to the starter’s destructured `{ teamId, config, elapsedSeconds }` parameter. Insert this at the start of the `.map(unit => {` callback before checking for a flag. Each free runner then resumes the usual sprint or return. A match reset repeats the wait. A round reset leaves the clock running.

```js
if (elapsedSeconds < 3) {
  return { unitId: unit.id, forward: 0, lateral: 0, turn: 0 };
}
```

## Host or join a match

For a local game, set `PTF_SERVER_URL` to the origin of the player's homepage. Run `npm ci` from this checkout, then choose a journey.

```sh
npm run match -- host
npm run match -- join LOBBY_ID
```

Join accepts the full ID or the unique eight-character ID in Games and obtains a fresh team key. To play again, run the same controller with the new ID. For an existing reservation, Games provides a command with your private environment. Pass `--replace` only to revoke its current key and disconnect its bot. Set `PTF_TEAM_NAME` for a custom team name and `PTF_MATCH_PASSWORD` for a private lobby. See [player workflows](PLAYER_GUIDE.md).

The website has walkthroughs for [Practice](https://programtheflag.dev/documentation.html#practice), [hosting](https://programtheflag.dev/documentation.html#host), and [joining](https://programtheflag.dev/documentation.html#connect). For a local game, open those paths on your local origin.

To build a strategy for the shared `ptf` CLI, use `runBot(strategy, process.env)`.
See `BOT_CONTRACT.md` in the export for the launch contract.

For tournaments, register your team in the bracket or through the SDK. To connect manually, use the URL, team ID, and key issued for your team. The SDK runner reconnects with those values across fixtures. For automatic fixture following with `runTournament`, see the player guide in `PLAYER_GUIDE.md`.

### Browser-local Practice

Open [Local Practice](https://programtheflag.dev/practice/local/). Select a map, set **Runners per team** and choose **External**, **CPU**, **CPU - Advanced** or **xtreme-CPU** for each team, then click **Apply settings**. Open **Connect bot** for your team, select Node, and click **Copy command**. The browser starts waiting automatically. Run the command from this checkout. If you copy the text manually or clipboard access fails, return to the browser and click **Connect**. It runs your strategy in `bot/controller.mjs`. Allow local-network access and wait for **Ready** before clicking **Start match**. **Reset match** keeps the current process running. To load edits, choose **Reconnect edited bot**, stop the old process if needed and run the fresh command. Check that the connection number changes. Each external team can use a separate checkout. The **Local Practice** action in `ptf` can also manage all of your projects in one terminal.

Requires Node 22 or newer.

### Connect to a reserved team

In **Games → Connect your bot**, choose **SDK CLI**. The browser remembers the last method you selected. Use **All methods** to switch. Keep the default **Bot file** or enter a path such as `bot/attack.mjs`. Export `inputs` from your strategy. Select **Copy launch command** and run it in this checkout. Keep the command private. In the match terminal press **R** to rebuild, **B** to switch files, **W** to watch or **Q** to disconnect. After closing the terminal, get a fresh command from **Games → Your team**.

For a custom low-level client, use the WebSocket URL, assigned team ID and credential from the reservation. Install your callbacks before connecting.

Wait for `connect()` before sending commands. You can reconnect the same client
after `onClose`. `onError` receives structured server rejections. Use
`onClientError` to handle local transport, protocol, and callback failures
through its `kind` property.

Use the connection details from your match reservation. For a
practice arena created at `/practice/online/`, copy both issued values and omit a team
ID by selecting the practice role:

```ts
const client = new ProgramTheFlagClient({
  url: "wss://programtheflag.dev/ws/v2/practice/ARENA_ID/controller",
  role: "practice",
  credential: "PRACTICE_CREDENTIAL",
});
client.lobbySetup = () => ({ name: "Runners" });
await client.connect();
```

## Public controller connections

Use the current SDK for `wss://programtheflag.dev`. The SDK sends the controller
credential in the upgrade request and sends the existing protocol v2 join
message once connected. Custom clients send `X-PTF-Controller-Credential`. For
match controllers also send `X-PTF-Team-Id` with the UTF-8 team ID
percent-encoded, using `%20` for spaces. Keep the exact team ID in the join
message. Practice controllers omit the team header and send a practice join.
Treat the credential header as a secret.

## Acknowledgments, pongs, and score breaks

Register callbacks before connecting to receive the payload and server tick.
An ACK identifies the accepted command sequence. For inputs, `appliedTick` is the
earliest eligible simulation tick. A newer batch from your team can supersede the
accepted inputs before then. A pong echoes your ping nonce. To receive countdown changes, request
score breaks when connecting. The same connection can supply upgrade headers.

```ts
client.onAck = (ack, tick) => console.log(tick, ack.acknowledgedSequence, ack.appliedTick);
client.onPong = (pong, tick) => console.log(tick, pong.nonce);
client.onScoreBreak = ({ countdown }, tick) => console.log(tick, countdown);
await client.connect({ scoreBreaks: true });
client.ping("bot-ping");
```

A countdown contains scoring team IDs, seconds remaining, and whether the field
will reset. A null countdown clears the break. Score breaks default to off.

A round-ending capture opens a five-second placement window. Use the team
configuration command with unit IDs and starting positions during the countdown.
The next formation becomes visible with two seconds left. Units keep their last
custom start or line up in the middle of their territory. Other captures pause
play for three seconds.

## Lobby setup

While the match is in the lobby, a controller can set its team's display
name, its units' display names, and their starting positions. Use unit IDs
from the lobby snapshot. Omitted fields leave existing values unchanged:

```ts
client.configureTeam({
  name: "The Runners",
  units: [{ unitId: "red-runner-1", name: "Scout" }],
});
```

Register `onConfig` to read the current setup at
`config.teamSetup?.[client.teamId]`. Once that reflects the setup you want,
call `client.setTeamReady(true)`. Changing the setup clears readiness.
Server rejections arrive through `onError`.

In a hosted match, the host starts play. In Practice, the arena stays in the
lobby until your controller calls `client.setTeamReady(true)`. Send movement
once the phase is `running`. A Practice reset preserves your team setup and
returns to the lobby, where your controller must signal readiness again.

## Neutral controls

Keep sending your decisions at the usual cadence. In hosted matches and
tournaments, `sendInputs` automatically omits commands with three zero axes
when it can verify every ID against your current roster. The server clears
previous commands for omitted units whenever it accepts a batch.

```ts
// Build one command per unit from the current snapshot.
const commands = snapshot.units
  .filter(unit => unit.teamId === client.teamId)
  .map(unit => ({ unitId: unit.id, forward: unit.jailed ? 0 : 0.5, lateral: 0, turn: 0 }));
// Send even when everyone is idle so old controls are released.
client.sendInputs(commands);
```

An all-neutral decision still sends one batch with `inputs: []`. Calling
`client.sendInputs([])` directly also clears all controls on acceptance.

On every `inputs` call, return one command per free unit on your team, even
while waiting. Set all three axes to zero for neutral units. Returning `[]`
from the strategy skips the entire send. The runner handles input pacing.

Nonzero commands for jailed units stay in the batch. The SDK keeps every row in Practice,
while awaiting a roster snapshot after connecting or reconfiguration, and
for oversized batches or unknown and opposing IDs. Duplicate IDs still fail
locally before filtering.

## Input timing

Refresh active controls every 100 ms or faster, even when their values have not
changed, and do not exceed the match's `maxInputRateHz`. The starter runner handles this automatically. If decisions run more slowly, refresh the
latest controls on a separate timer within the input limit; stop that timer
when the controller closes or stops intentionally. Each controller sends its own input refreshes.

The server substitutes neutral controls after 250 ms of simulation time without
fresh input, rounded up to a whole tick. Heartbeats do not refresh controls.
Tick and input rates must be 10–60 Hz; state updates must be 10–20 Hz and no
greater than the tick rate. Configurations below these minimums are rejected.

## Hosted CPU teams

A team's optional match-configuration `controllerType` is `"external"` (the
default), `"cpu"`, `"cpu_advanced"` or `"cpu_xtreme"`. The host selects the controller in the
lobby. All three CPU types reject external SDK joins with `cpu_team`. Reset to the lobby and choose
External before connecting an SDK controller. CPU inputs use the same replay
format as external inputs.

## Tests

From a standalone SDK checkout, run `npm ci`, then `npm test`. In the Program the Flag monorepo, use `npm run test:sdk` from the root.
