# Program the Flag Node SDK

## 1. Capture a flag in the browser demo

Open the [capture demo](https://programtheflag.dev/how-to-play.html#demo), try the Browser tab and its copyable JavaScript, or select your SDK tab and run this command from the standalone SDK checkout after running `npm ci`.

```sh
npm run how-to-play-demo
```

The command opens the demo in your default browser and pairs automatically. Allow local network access if prompted. If needed, choose **Connect manually** in the SDK tab and paste the pairing code from your terminal. The bot joins, signals ready, picks up the flag, brakes, turns, and accelerates home. Edit the strategy in `bin/capture-controls.mjs`. When testing on another origin, use the command shown on that page.

## 2. Try the circle-driving tutorial

From the same checkout, start a private hosted Practice arena. For a local server, set `PTF_SERVER_URL` to its origin first.

```sh
npm run practice-example
```

Sign in when prompted and open **Watch practice** in a browser signed into the same account. The first unit circles on open grass. Press Ctrl+C to end the arena. In `controls` in `bin/practice-example.mjs`, change the turn input from `0.75` to `0`. Run the command again and open its new watch link to see the runner accelerate straight ahead.

## Play with your own controller

After editing your strategy, run `npm run play -- bot test` or choose **Bots → Test my bot**. The [offline check](PLAYER_GUIDE.md#test-your-bot) runs the actual controller through a match and tournament, including resets, disconnects and a new roster. Append the path to a trusted `bot.toml` to test a separate project.

Run `npm run practice` to start hosted Practice on Grass Field with your edited bot. The CLI uses your active profile or `PTF_SERVER_URL` and prompts for sign-in when needed.

Edit `bot/controller.mjs` in the standalone checkout and run `npm ci && npm run play` to open the player TUI with your bot selected. Choose **Play against CPU** for a default match with a live score and clock, or **Practice with this bot** to choose a scripted course, built-in map, or released tournament preset. Sign in, review your controller and roster, then start Practice. Choose **Watch in browser** to see it run.

Already reserved a team in Games? In the player menu, check the server under **Profiles** (6), then press **4** for **Matches**. Sign in with the same account and select **Connect bot** for your match and team. Press Enter to start the bot. Your browser key stays valid.

In **Practice**, choose **Obstacle Course** or **1v1**, then **Start locally** or **Start online**. See [Practice exercises](PLAYER_GUIDE.md#practice-exercises). Run `npm run practice -- list` for IDs, `npm run practice -- --preset 1v1` for hosted play or `npm run play -- local --preset obstacle-course` for browser-hosted play. The player API exposes `practicePresets()`. Supply the chosen ID as `presetId` when creating Practice.

For an official tournament, run `npm run tournament -- join TOURNAMENT_ID` from this checkout. The command builds your edited starter, registers or resumes your team, and waits for fixtures. For headless sign-in or a team key already issued by the website, see the [tournament launch instructions](PLAYER_GUIDE.md#enter-or-resume-from-a-terminal).

Your starter receives each fixture's resolved terrain and roster through `context.config`. Use the current unit radius for wall clearance when planning a route. [Read the fixture map](BOT_CONTRACT.md#read-the-fixture-map).

[Browse the Node.js API reference](API.md). It lists the package exports, method signatures, callback payloads and fields. The same comments appear in JavaScript and TypeScript editors. From a standalone checkout, run `npm ci && npm run docs` to regenerate it.

## Host or join a match

For a local game, set `PTF_SERVER_URL` to the origin of the player's homepage. Run `npm ci` from this checkout, then choose a journey.

```sh
npm run match -- host
npm run match -- join LOBBY_ID
```

Join accepts the full ID or the unique eight-character ID in Games and obtains a fresh team key. To play again, run the same controller with the new ID. For an existing reservation, Games provides a command with your private environment. Pass `--replace` only to revoke its current key and disconnect its bot. Set `PTF_TEAM_NAME` for a custom team name and `PTF_MATCH_PASSWORD` for a private lobby. See [player workflows](PLAYER_GUIDE.md).

The website has walkthroughs for [Practice](https://programtheflag.dev/how-to-play.html#practice), [hosting](https://programtheflag.dev/how-to-play.html#host), and [joining](https://programtheflag.dev/how-to-play.html#connect). For a local game, open those paths on your local origin.

To build a strategy for the shared `ptf` CLI, use `runBot(strategy, process.env)`.
See `BOT_CONTRACT.md` in the export for the launch contract.

For tournaments, register your team in the bracket or through the SDK. To connect manually, use the URL, team ID, and key issued for your team. The controller example reconnects with those values across fixtures. For automatic fixture following with `runTournament`, see the player guide in `PLAYER_GUIDE.md`.

### Browser-local Practice

Sign in and open [Local Practice](https://programtheflag.dev/practice/local/). Select a map and choose **External**, **CPU** or **CPU - Advanced** for each team, then click **Apply settings**. Open **Connect bot** for your team, select Node, and run the complete command from this checkout. It runs your strategy in `bot/controller.mjs`. Allow local-network access, then click **Start match** in the browser. Each external team can use a separate checkout. The **Local Practice** action in `ptf` can also manage all of your projects in one terminal.

Requires Node 22 or newer.

Claim an open team in Games to obtain its WebSocket URL, team ID and credential. Supply them through your environment.

```ts
import { ProgramTheFlagClient } from "@program-the-flag/node-sdk";

const client = new ProgramTheFlagClient({
  url: process.env.PTF_URL!,
  teamId: process.env.PTF_TEAM_ID!,
  credential: process.env.PTF_CREDENTIAL!,
});
let readySent = false, nextInput = 0, interval = 100;
client.onConfig = config => { interval = 1000 / Math.min(20, config.maxInputRateHz); };
client.onSnapshot = (snapshot) => {
  if (snapshot.phase === "lobby") {
    if (!readySent) {
      client.setTeamReady(true);
      readySent = true;
    }
    return;
  }
  readySent = false;
  const now = performance.now();
  if (snapshot.phase !== "running" || now < nextInput) return;
  nextInput = now + interval;
  client.sendInputs(
    snapshot.units
      .filter((unit) => unit.teamId === client.teamId).slice(0, 1)
      .filter((unit) => !unit.jailed)
      .map((unit) => ({ unitId: unit.id, forward: 0.5, lateral: 0, turn: 0.75 })),
  );
};
await client.connect();
```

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
The strategy runner skips a decision when your strategy returns `[]`.
Return explicit neutral commands to release controls through the runner.

Nonzero commands for jailed units stay in the batch. The SDK keeps every row in Practice,
while awaiting a roster snapshot after connecting or reconfiguration, and
for oversized batches or unknown and opposing IDs. Duplicate IDs still fail
locally before filtering.

## Input timing

Refresh active controls every 100 ms or faster, even when their values have not
changed, and do not exceed the match's `maxInputRateHz`. The snapshot-driven
example meets this cadence at the supported 10–20 Hz update rates, provided
the callback remains responsive. If decisions run more slowly, refresh the
latest controls on a separate timer within the input limit; stop that timer
when the controller closes or stops intentionally. Each controller sends its own input refreshes.

The server substitutes neutral controls after 250 ms of simulation time without
fresh input, rounded up to a whole tick. Heartbeats do not refresh controls.
Tick and input rates must be 10–60 Hz; state updates must be 10–20 Hz and no
greater than the tick rate. Configurations below these minimums are rejected.

## Hosted CPU teams

A team's optional match-configuration `controllerType` is `"external"` (the
default), `"cpu"` or `"cpu_advanced"`. The host selects the controller in the
lobby. Both CPU types reject external SDK joins with `cpu_team`. Reset to the lobby and choose
External before connecting an SDK controller. CPU inputs use the same replay
format as external inputs.

## Tests

From a standalone SDK checkout, run `npm ci`, then `npm test`. In the Program the Flag monorepo, use `npm run test:sdk` from the root.
