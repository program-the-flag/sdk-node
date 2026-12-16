import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { decode, encode } from "@msgpack/msgpack";
import { WebSocket as PeerSocket, WebSocketServer } from "ws";
import { listenLocalPractice } from "../bin/local-practice.mjs";
import { PlayerClient, ProgramTheFlagClient, ProtocolError } from "../dist/index.js";
import { runBot } from "../dist/runner.js";
import { StateFrameDecoder } from "../dist/state-frame.js";
const localFixtures = new URL("../fixtures/v2/", import.meta.url);
const fixtures = existsSync(localFixtures)
  ? localFixtures
  : new URL("../../../protocol/fixtures/v2/", import.meta.url);
const fixture = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, fixtures), "utf8"));

const stateFrames = fixture("state-frames");
const inputs = fixture("unit-inputs");
const keyframe = Buffer.from(stateFrames.keyframe, "hex");
const dynamic = Buffer.from(stateFrames.dynamic, "hex");
const arrayBuffer = (bytes) => Uint8Array.from(bytes).buffer;

test("pairing an ineligible local client closes the socket cleanly", async () => {
  const origin = "https://practice.example.test";
  const controller = new ProgramTheFlagClient({ role: "controller", teamId: "red", url: "", credential: "" });
  const listener = await listenLocalPractice(controller, { origin });
  const [port, secret] = listener.code.split(".");
  const peer = new PeerSocket(`ws://127.0.0.1:${port}/practice/${secret}`, { origin });
  try {
    const [code] = await once(peer, "close");
    assert.equal(code, 1011);
  } finally {
    peer.terminate();
    listener.close();
  }
});

test("the decoder preserves its baseline after an invalid jail lock", () => {
  const decoder = new StateFrameDecoder();
  assert.equal(decoder.decode(arrayBuffer(dynamic)), null);
  const locked = decoder.decode(arrayBuffer(keyframe)).snapshot.units[1];
  assert.equal(locked.jailed, true);
  assert.equal(locked.jailLocked, true);
  const invalid = decode(dynamic);
  invalid[9][0][8] = true;
  assert.throws(() => decoder.decode(arrayBuffer(encode(invalid))), /jail lock on a free unit/);
  const unlocked = decoder.decode(arrayBuffer(dynamic)).snapshot.units[1];
  assert.equal(unlocked.jailed, true);
  assert.equal(unlocked.jailLocked, false);
});

test("v4 cooldowns track jail owners across keyframes and dynamic frames", () => {
  const decoder = new StateFrameDecoder();
  const read = key => decoder.decode(arrayBuffer(Buffer.from(stateFrames[key], "hex"))).snapshot;
  assert.deepEqual(read("cooldown").jailbreakCooldownTicks, { blue: 450 });
  const next = read("cooldownDynamic");
  assert.deepEqual(next.jailbreakCooldownTicks, { blue: 447 });
  assert.equal(next.clock.secondsRemaining, 89);
  const bad = decode(Buffer.from(stateFrames.cooldown, "hex"));
  bad[12] = [1];
  assert.throws(() => decoder.decode(arrayBuffer(encode(bad))));
});

test("overtime keyframes and dynamic frames update the clock and pickup totals", () => {
  const decoder = new StateFrameDecoder();
  const read = key => decoder.decode(arrayBuffer(Buffer.from(stateFrames[key], "hex"))).snapshot;
  const first = read("overtime");
  assert.deepEqual(first.clock, { overtime: true, secondsRemaining: 90 });
  assert.deepEqual(first.scores.map(s => s.flagPickups), [4, 3]);
  const next = read("overtimeDynamic");
  assert.equal(next.clock.secondsRemaining, 89);
  assert.equal(next.scores[1].flagPickups, 4);
});

test("the shared binary fixture decodes independently for each session", () => {
  const decoder = new StateFrameDecoder();
  assert.equal(decoder.decode(arrayBuffer(dynamic)), null);
  const first = decoder.decode(arrayBuffer(keyframe));
  assert.equal(first.tick, 20);
  assert.equal(first.snapshot.units[0].carryingFlagId, "red-flag");
  assert.equal(first.snapshot.flags[1].carrierUnitId, "blue-runner-1");
  assert.equal(first.snapshot.units[1].carryingFlagId, null);
  assert.equal(first.snapshot.units[1].jailLocked, true);
  assert.equal(first.snapshot.teams[0].lastProcessedSequence, 8);
  assert.equal(first.snapshot.scores[0].score, 0xffff_ffff);

  for (const mutate of [
    (frame) => { frame[0] = 1; },
    (frame) => { frame[1] = 3; },
    (frame) => { frame[2] = 2 ** 53; },
    (frame) => { frame[5] = "invalid"; },
    (frame) => { frame[8][0][0] = 1; },
    (frame) => { frame[9][0][0] = Infinity; },
    (frame) => { frame[9][0][7] = 9; },
    (frame) => { frame[10].pop(); },
  ]) {
    const corrupted = decode(keyframe);
    corrupted[2] = 3;
    mutate(corrupted);
    assert.throws(() => decoder.decode(arrayBuffer(encode(corrupted))), /invalid binary state frame/);
    assert.equal(decoder.decode(arrayBuffer(dynamic)).snapshot.units[0].position.x, 1.5);
  }
  const trailing = Buffer.concat([keyframe, Buffer.of(0)]);
  assert.throws(() => decoder.decode(arrayBuffer(trailing)));
  assert.equal(decoder.decode(arrayBuffer(keyframe)).fresh, false);
  assert.equal(new StateFrameDecoder().decode(arrayBuffer(dynamic)), null);
});

test("discovery excludes reserved matches even when another team is open", async () => {
  const player = new PlayerClient();
  const lobby = { phase: "lobby", openTeams: [{ teamId: "blue" }] };
  const open = { gameId: "available", gameType: "match", playerJoining: lobby };
  player.listGames = async () => [
    { ...open, gameId: "reserved", playerJoining: { ...lobby, ownTeam: { teamId: "red" } } },
    { ...open, gameId: "full", playerJoining: { ...lobby, openTeams: [] } },
    { ...open, gameId: "started", playerJoining: { ...lobby, phase: "running" } },
    open,
  ];
  assert.deepEqual(await player.joinableMatches(), [open]);
});

async function wireFixture(t, role = "controller") {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  t.after(async () => {
    for (const peer of server.clients) peer.terminate();
    await new Promise((resolve) => server.close(resolve));
  });
  const client = new ProgramTheFlagClient({
    url: `ws://127.0.0.1:${server.address().port}`,
    ...(role === "practice" ? { role } : { teamId: "red" }),
    credential: "fixture",
  });
  async function join(options) {
    const connection = once(server, "connection");
    const welcome = client.connect(options);
    welcome.catch(() => {});
    const [peer, request] = await connection;
    const url = new URL(request.url, "http://localhost");
    assert.equal(url.pathname, "/");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      asymmetricMaps: "1",
      diagonalJails: "1",
      stateFrame: "4",
      ...(role === "controller" ? { connectionMetrics: "1", matchResult: "1" } : {}),
    });
    const [message] = await once(peer, "message");
    const envelope = JSON.parse(message);
    assert.deepEqual(Object.keys(envelope).sort(), ["payload", "sequence", "tick", "type"]);
    assert.equal(envelope.type, "join");
    assert.equal(envelope.sequence, 1);
    assert.equal(envelope.tick, 0);
    return { peer, welcome, request, envelope };
  }
  return { client, join };
}

function send(peer, type, payload, tick = 10) {
  peer.send(JSON.stringify({ type, sequence: 1, tick, payload }));
}

function welcome(peer) {
  send(peer, "welcome", { connectionId: "fixture", role: "controller", teamId: "red", phase: "running" });
}

test("sendInputs validates all rows and automatically omits only known neutral controls", { timeout: 8000 }, async t => {
  const { client, join } = await wireFixture(t);
  const neutral = { unitId: "red-runner-1", forward: 0, lateral: 0, turn: 0 };
  const turn = { ...neutral, unitId: "red-runner-2", turn: 0.00001 };
  const attempt = await join();
  const { peer } = attempt;
  welcome(peer);
  await attempt.welcome;
  async function check(rows, expected) {
    const message = once(peer, "message");
    client.sendInputs(rows);
    const envelope = JSON.parse((await message)[0]);
    assert.equal(envelope.type, "unit_inputs");
    assert.deepEqual(envelope.payload.inputs, expected);
    return envelope;
  }
  await check([neutral], [neutral]); // No roster yet.
  const state = new Promise(resolve => { client.onSnapshot = resolve; });
  const red = { id: neutral.unitId, teamId: "red" };
  send(peer, "state_snapshot", { phase: "running", scores: [], teams: [], flags: [],
    units: [red, { ...red, id: turn.unitId, jailed: true }, { id: "blue", teamId: "blue" }] });
  const snapshot = await state;
  snapshot.units[2].teamId = "red"; // A user callback cannot grant ownership.
  assert.throws(() => client.sendInputs([neutral, neutral]), /duplicate/);
  assert.throws(() => client.sendInputs([neutral, { ...turn, forward: NaN }]), /finite/);
  const mixed = Object.freeze([Object.freeze(neutral), turn]);
  const sent = await check(mixed, [turn]);
  assert.equal(sent.sequence, 3);
  assert.deepEqual(mixed, [neutral, turn]);
  await check([{ ...neutral, lateral: -0 }], []);
  await check([], []);
  for (const other of [{ ...neutral, unitId: "blue" }, { ...neutral, unitId: "unknown" }]) {
    await check([neutral, other], [neutral, other]);
    await check([...mixed, other], [...mixed, other]);
  }
  await check([{ ...neutral, typo: 0 }], [{ ...neutral, typo: 0 }]);
  // Four own keys, but unitId would never reach the server.
  const inherited = Object.assign(Object.create({ unitId: neutral.unitId }),
    { _id: neutral.unitId, forward: 0, lateral: 0, turn: 0 });
  await check([inherited], [{ ...inherited }]);
  const config = new Promise(resolve => { client.onConfig = resolve; });
  send(peer, "match_config", { seed: 1, tickRateHz: 30, updateRateHz: 20, maxInputRateHz: 30,
    field: {}, roster: [], teams: [], terrain: [] });
  await config;
  await check([neutral], [neutral]);
  const frame = new Promise(resolve => { client.onSnapshot = resolve; });
  peer.send(keyframe);
  await frame;
  assert.equal((await check([neutral], [])).tick, 20);
  const closed = new Promise(resolve => { client.onClose = resolve; });
  client.close();
  await closed;
  const second = await join();
  welcome(second.peer);
  await second.welcome;
  const received = once(second.peer, "message");
  client.sendInputs([neutral]);
  const first = JSON.parse((await received)[0]);
  assert.equal(first.sequence, 2);
  assert.deepEqual(first.payload.inputs, [neutral]);
});

for (const local of [false, true]) {
  test(`sendInputs preserves explicit neutral rows for ${local ? "invited local" : "hosted"} Practice`,
    { timeout: 8000 }, async t => {
      const { client, join } = await wireFixture(t, local ? "controller" : "practice");
      let peer, connected;
      if (local) {
        const origin = "https://practice.example.test";
        const listener = await listenLocalPractice(client, { origin, teamId: "red" });
        const [port, secret] = listener.code.split(".");
        peer = new PeerSocket(`ws://127.0.0.1:${port}/practice/${secret}`, { origin });
        t.after(() => { peer.terminate(); listener.close(); });
        const handshake = [];
        await new Promise(resolve => {
          const read = data => {
            handshake.push(data.toString());
            if (handshake.length === 2) { peer.off("message", read); resolve(); }
          };
          peer.on("message", read);
        });
        assert.equal(handshake[0], "stateFrame=4");
        assert.equal(JSON.parse(handshake[1]).type, "join");
        connected = listener.connected;
      } else {
        ({ peer, welcome: connected } = await join());
      }
      send(peer, "welcome", { connectionId: "test", role: client.role, teamId: "red", phase: "running" });
      await connected;
      const received = once(peer, "message");
      const row = { unitId: "red-runner-1", forward: 0, lateral: 0, turn: 0 };
      client.onSnapshot = () => client.sendInputs([row]);
      peer.send(keyframe);
      assert.deepEqual(JSON.parse((await received)[0]).payload.inputs, [row]);
    });
}

test("normal runners retry a disconnect, finish on a result or late input, and reject revoked keys", { timeout: 9000 }, async t => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  t.after(() => {
    for (const peer of server.clients) peer.terminate();
    server.close();
  });
  const env = { PTF_URL: `ws://127.0.0.1:${server.address().port}`, PTF_ROLE: "controller",
    PTF_CREDENTIAL: "fixture", PTF_TEAM_ID: "red" };
  const play = () => runBot({ inputs: () => [] }, env);
  let attempts = 0;
  server.on("connection", peer => peer.once("message", () => {
    welcome(peer);
    switch (++attempts) {
      case 1: peer.close(); break;
      case 2:
        send(peer, "match_result", { decision: "draw", winner: null, tournament: null,
          teams: ["red", "blue"].map(id => ({ id, name: id, color: "#123456", score: 0, flagPickups: 1 })) });
        peer.close();
        break;
      case 3: send(peer, "error", { code: "match_finished", message: "result is final", recoverable: true }); break;
      default: send(peer, "error", { code: "credential_revoked", message: "revoked", recoverable: false });
    }
  }));
  await play();
  assert.equal(attempts, 2);
  await play();
  assert.equal(attempts, 3);
  await assert.rejects(play(), ProtocolError);
});

test("runner distinguishes reconnects from new fixtures and sends neutral decisions", { timeout: 15_000 }, async () => {
  const sizes = [2, 2, 8];
  const resets = [];
  const seen = [];
  const sent = [];
  const neutral = { unitId: "red-runner-1", forward: 0, lateral: 0, turn: 0 };
  let fixtureIndex = 0;
  const http = createServer((_, response) => {
    response.writeHead(fixtureIndex < sizes.length ? 204 : 410).end();
  });
  const sockets = new WebSocketServer({ server: http });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  sockets.on("connection", (peer) => {
    const index = fixtureIndex++;
    peer.once("message", () => {
      welcome(peer);
      send(peer, "match_config", { seed: 1, tickRateHz: 30, updateRateHz: 15, maxInputRateHz: 15,
        field: { width: 100, height: 60 }, teams: [{id: "red", name: "Fixture " + index}],
        terrain: [{ kind: "wall", bounds: { x: index + 10 } }], roster: [{ count: sizes[index] }] });
      peer.on("message", data => {
        const command = JSON.parse(data);
        sent.push([command.tick, command.sequence, command.payload.inputs]);
        if (command.tick === 24) {
          // No peer close. The runner must resume polling after this late input.
          send(peer, "error", { code: "match_finished", message: "result is final",
            relatedSequence: command.sequence, recoverable: true });
        } else if (command.tick === 14) peer.close();
      });
      const units = Array.from({ length: sizes[index] }, (_, i) => ({ id: "red-runner-" + (i + 1), teamId: "red" }));
      // Reconnect mid-match, then join a new fixture already in progress.
      for (const tick of index === 1 ? [20, 22, 24] : [10, 12, 14]) {
        send(peer, "state_snapshot", { phase: "running", scores: [], teams: [], units, flags: [] }, tick);
      }
    });
  });
  try {
    let decision = 0;
    await runBot({ onReset(reason, { teamName, tick, elapsedSeconds }) {
      resets.push([reason, teamName, tick, elapsedSeconds, decision]);
    }, inputs(_state, { config, teamName }) {
      const step = decision++ % 3;
      if (step === 1) return [neutral];
      if (step === 2) return [{ ...neutral, forward: 1 }];
      seen.push([teamName, config.roster[0].count, config.terrain[0].bounds.x, Object.isFrozen(config.terrain[0].bounds)]);
      return [];
    } }, { PTF_URL: `ws://127.0.0.1:${http.address().port}/ws/v2/tournaments/test/controller`,
      PTF_CREDENTIAL: "fixture", PTF_ROLE: "tournament", PTF_TEAM_ID: "red", PTF_TEAM_NAME: "   " });
    assert.deepEqual(seen, [["Fixture 0", 2, 10, true], ["Fixture 1", 2, 11, true], ["Fixture 2", 8, 12, true]]);
    assert.deepEqual(resets, [["match", "Fixture 2", 10, 10 / 30, 6]]);
    const expected = [[12, 2, []], [14, 3, [{ ...neutral, forward: 1 }]]];
    assert.deepEqual(sent, [...expected, ...expected.map(([tick, ...rest]) => [tick + 10, ...rest]), ...expected]);
  } finally {
    for (const peer of sockets.clients) peer.terminate();
    await new Promise(resolve => sockets.close(resolve));
    await new Promise(resolve => http.close(resolve));
  }
});

test("runner repeats a timed opening across lobby resets and keeps the clock across rounds", { timeout: 10_000 }, async t => {
  let joined = false;
  const http = createServer((_, response) => response.writeHead(joined ? 410 : 204).end());
  const sockets = new WebSocketServer({ server: http });
  t.after(() => {
    for (const peer of sockets.clients) peer.terminate();
    sockets.close();
    http.close();
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const sent = [];
  sockets.once("connection", peer => {
    joined = true;
    peer.once("message", () => {
      welcome(peer);
      const units = [{ id: "red-1", teamId: "red" }];
      const frame = (phase, tick) => send(peer, "state_snapshot", { phase, scores: [], teams: [], units, flags: [] }, tick);
      const event = (kind, eventId, tick) => send(peer, "game_event", { eventId, kind, message: kind }, tick);
      peer.on("message", raw => {
        const command = JSON.parse(raw);
        if (command.type !== "unit_inputs") return;
        sent.push(command.payload.inputs[0]?.forward ?? 0);
        if (sent.length === 9) peer.close();
      });
      for (const [index, hz] of [10, 20, 60].entries()) {
        send(peer, "match_config", { seed: 1, tickRateHz: hz, updateRateHz: hz, maxInputRateHz: hz,
          field: { width: 100, height: 60 }, teams: [{ id: "red" }], terrain: [], roster: [] }, 0);
        if (index === 1) event("match_reset", 4, 0);
        frame("lobby", 0);
        if (index === 2) event("match_reset", 5, 0);
        frame("lobby", 0);
        frame("running", 0);
        frame("paused", hz);
        frame("running", 3 * hz - 1);
        frame("running", 3 * hz);
        if (index === 0) {
          event("scored", 1, 31);
          event("round_reset", 2, 81);
          event("round_reset", 2, 81);
          event("round_reset", 3, 150);
        }
      }
    });
  });
  const calls = [];
  await runBot({
    onReset(reason, context) { calls.push([reason, context]); },
    setup(_state, context) { calls.push(["setup", context]); return { name: context.teamName }; },
    inputs(state, context) {
      calls.push(["inputs", context]);
      return [{ unitId: state.units[0].id, forward: context.elapsedSeconds < 3 ? 0 : 1, lateral: 0, turn: 0 }];
    },
  }, { PTF_URL: `ws://127.0.0.1:${http.address().port}/`, PTF_ROLE: "tournament", PTF_CREDENTIAL: "fixture", PTF_TEAM_ID: "red" });
  const opening = hz => [["setup", 0, 0], ["inputs", 0, 0], ["inputs", hz * 3 - 1, (hz * 3 - 1) / hz], ["inputs", hz * 3, 3]];
  assert.deepEqual(calls.map(([kind, { tick, elapsedSeconds }]) => [kind, tick, elapsedSeconds]), [
    ...opening(10), ["round", 81, 8.1], ["round", 150, 15],
    ["match", 0, 0], ...opening(20), ["match", 0, 0], ...opening(60),
  ]);
  assert.deepEqual(sent, [0, 0, 1, 0, 0, 1, 0, 0, 1]);
});

test("reports matching ACKs and active state gaps when the server enables diagnostics", { timeout: 6_000 }, async (t) => {
  const { client, join } = await wireFixture(t);
  const { peer, welcome } = await join();
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const state = (phase, tick) => send(peer, "state_snapshot", { phase, scores: [], teams: [], units: [], flags: [] }, tick);
  send(peer, "welcome", { connectionId: "fixture", role: "controller", teamId: "red", phase: "running", connectionMetrics: true });
  await welcome;

  const input = once(peer, "message");
  client.sendInputs(inputs.payload.inputs);
  const sequence = JSON.parse((await input)[0]).sequence;
  state("running", 11);
  await delay(120);
  state("running", 15);
  send(peer, "ack", { acknowledgedSequence: sequence, appliedTick: 16 }, 15);
  state("paused", 16);
  await delay(2_000);

  const report = once(peer, "message");
  state("running", 17);
  const message = JSON.parse((await report)[0]);
  assert.equal(message.type, "connection_samples");
  assert.equal(message.payload.ackMs.length, 1);
  assert.ok(message.payload.ackMs[0] >= 100);
  assert.equal(message.payload.stateGapMs.length, 1);
  assert.ok(message.payload.stateGapMs[0] >= 100);
});

test("sends extra headers only on the requested handshake", { timeout: 8_000 }, async (t) => {
  const { join } = await wireFixture(t);
  const first = await join({ headers: {
    "Cf-Access-Token": "fixture-token",
    "x-ptf-controller-credential": "cannot-override",
    "x-ptf-team-id": "cannot-override",
  } });
  assert.equal(first.request.headers["cf-access-token"], "fixture-token");
  assert.equal(first.request.headers["x-ptf-controller-credential"], "fixture");
  assert.equal(first.request.headers["x-ptf-team-id"], "red");
  assert.equal(first.envelope.payload.credential, "fixture");
  assert.equal(JSON.stringify(first.envelope).includes("fixture-token"), false);
  first.peer.close(1000);
  await assert.rejects(first.welcome);
  const second = await join();
  assert.equal(second.request.headers["cf-access-token"], undefined);
  assert.equal(second.request.headers["x-ptf-controller-credential"], "fixture");
  welcome(second.peer);
  await second.welcome;
});

test("connection attempts reset after rejection, cancel, and disconnect", { timeout: 8_000 }, async (t) => {
  const { client, join } = await wireFixture(t);
  const first = await join();
  await assert.rejects(client.connect(), /already connecting/);
  assert.throws(() => client.sendInputs([]), /not connected/);
  send(first.peer, "error", { code: "invalid_credential", message: "fixture", recoverable: false });
  await assert.rejects(first.welcome, ProtocolError);

  const second = await join();
  assert.equal(client.connected, false);
  client.close();
  await assert.rejects(second.welcome, /canceled/);

  const third = await join();
  welcome(third.peer);
  await third.welcome;
  assert.equal(client.connected, true);
  const received = once(third.peer, "message");
  client.sendInputs(inputs.payload.inputs);
  assert.deepEqual(JSON.parse((await received)[0]), inputs);
  const closed = new Promise((resolve) => { client.onClose = resolve; });
  client.close();
  await closed;

  const fourth = await join();
  assert.equal(client.connected, false);
  welcome(fourth.peer);
  await fourth.welcome;
  assert.equal(client.connected, true);
});

test("lobby setup survives either reset delivery order", { timeout: 8000 }, async t => {
  const {client, join} = await wireFixture(t);
  const {peer, welcome: connected} = await join();
  client.lobbySetup = () => ({ name: "Runners" });
  welcome(peer);
  await connected;
  const snapshot = phase => send(peer, "state_snapshot", { phase, scores: [], teams: [], units: [], flags: [] });
  const reset = () => send(peer, "game_event", { eventId: 1, kind: "match_reset", message: "match reset" });
  let previous = 0;
  for (const snapshotFirst of [true, false]) {
    snapshot("running");
    const configured = once(peer, "message");
    if (!snapshotFirst) reset();
    snapshot("lobby");
    const [setup] = await configured;
    const {type, sequence} = JSON.parse(setup);
    assert.equal(type, "configure_team");
    if (snapshotFirst) reset();
    const ready = once(peer, "message");
    if (previous) send(peer, "ack", { acknowledgedSequence: previous, appliedTick: null });
    send(peer, "ack", { acknowledgedSequence: sequence, appliedTick: null });
    const command = JSON.parse((await ready)[0]);
    assert.equal(command.type, "set_team_ready");
    const acknowledged = new Promise(resolve => { client.onReady = resolve; });
    send(peer, "ack", { acknowledgedSequence: command.sequence, appliedTick: null });
    await acknowledged;
    previous = sequence;
  }
});

for (const role of ["controller", "practice"]) {
  test(`${role} sends team setup before readiness`, { timeout: 8_000 }, async (t) => {
    const { client, join } = await wireFixture(t, role);
    const setup = fixture("configure-team");
    const ready = fixture("set-team-ready");
    const attempt = await join();
    assert.equal(attempt.envelope.payload.role, role);
    send(attempt.peer, "welcome", {
      connectionId: "fixture",
      role,
      teamId: role === "practice" ? "player" : "red",
      phase: "lobby",
    });
    await attempt.welcome;
    const received = [];
    const commands = new Promise((resolve) => {
      attempt.peer.on("message", (message) => {
        received.push(JSON.parse(message));
        if (received.length === 2) resolve(received);
      });
    });
    client.configureTeam(setup.payload);
    client.setTeamReady(true);
    assert.deepEqual(await commands, [setup, ready]);
  });
}

test("missing keyframes coalesce and SDK distinguishes protocol and callback failures", { timeout: 8_000 }, async (t) => {
  const { client, join } = await wireFixture(t);
  const errors = [];
  client.onClientError = (error) => errors.push(error.kind);
  const attempt = await join();
  welcome(attempt.peer);
  await attempt.welcome;
  const requested = once(attempt.peer, "message");
  attempt.peer.send(dynamic);
  attempt.peer.send(dynamic);
  const request = JSON.parse((await requested)[0]);
  assert.equal(request.type, "request_keyframe");
  assert.equal(request.sequence, 2);

  const delivered = new Promise((resolve) => {
    client.onSnapshot = (snapshot, tick) => {
      if (tick === 20) throw new Error("fixture callback");
      resolve(snapshot);
    };
  });
  attempt.peer.send(keyframe);
  attempt.peer.send(dynamic);
  assert.equal((await delivered).units[0].position.x, 1.5);
  assert.deepEqual(errors, ["callback"]);
  assert.equal(client.connected, true);
  const closed = new Promise((resolve) => { client.onClose = resolve; });
  attempt.peer.send("malformed");
  await closed;
  assert.deepEqual(errors, ["callback", "protocol"]);
});

test("open socket that never welcomes has a bounded handshake", { timeout: 8_000 }, async (t) => {
  const { client, join } = await wireFixture(t);
  const attempt = await join();
  await assert.rejects(attempt.welcome, (error) => error.kind === "transport" && /timed out/.test(error.message));
  assert.equal(client.connected, false);
});

test("negotiates score breaks with headers and dispatches controller events", { timeout: 8_000 }, async (t) => {
  const { client, join } = await wireFixture(t);
  const messages = fixture("controller-events");
  const received = [];
  const collect = (payload, tick) => received.push({ payload, tick });
  client.onAck = collect;
  client.onPong = collect;
  const delivered = new Promise((resolve) => {
    client.onScoreBreak = (payload, tick) => {
      collect(payload, tick);
      if (payload.countdown === null) resolve();
    };
  });
  const first = await join({ headers: { "Cf-Access-Token": "test" }, scoreBreaks: true });
  assert.equal(first.request.headers["cf-access-token"], "test");
  assert.equal(first.peer.protocol, "ptf-score-break-v2");
  welcome(first.peer);
  await first.welcome;
  for (const message of messages) first.peer.send(JSON.stringify(message));
  await delivered;
  assert.deepEqual(received, messages.map(({ payload, tick }) => ({ payload, tick })));

  const baseline = new Promise((resolve) => { client.onSnapshot = resolve; });
  first.peer.send(keyframe);
  await baseline;
  const closed = new Promise((resolve) => { client.onClose = resolve; });
  send(first.peer, "score_break", {});
  await closed;
  const second = await join();
  assert.equal(second.peer.protocol, "");
  welcome(second.peer);
  await second.welcome;
  const request = once(second.peer, "message");
  second.peer.send(dynamic);
  assert.equal(JSON.parse((await request)[0]).type, "request_keyframe");
});
