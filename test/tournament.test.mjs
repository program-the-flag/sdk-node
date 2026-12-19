import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";
import { WebSocketServer } from "ws";
import { ApiError, PlayerClient } from "../dist/index.js";
import { runBot } from "../dist/runner.js";

const local = new URL("../fixtures/v2/", import.meta.url);
const fixtures = existsSync(local) ? local : new URL("../../../protocol/fixtures/v2/", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("tournament-readiness.json", fixtures), "utf8"));
const grant = cases.entrant.at(-1).response;
const base = "/api/v2/tournaments/cup/";

async function serve(t, handle) {
  const server = createServer(handle);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return server;
}

// Compare the actual wire requests. An absent body is distinct from {} or null.
async function player(t, steps) {
  const requests = [];
  const server = await serve(t, async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const step = steps[requests.length];
    const headers = req.headers;
    requests.push({
      method: req.method, path: req.url.split("?")[0],
      body: body ? JSON.parse(body) : undefined, runner: headers["x-ptf-runner"],
      credential: headers["x-ptf-controller-credential"], team: headers["x-ptf-team-id"],
    });
    res.writeHead(step?.status ?? 500, { "Content-Type": "application/json" });
    res.end(JSON.stringify(step?.response ?? {}));
  });
  t.after(() => assert.deepEqual(requests, steps.map(step => ({
    method: step.method ?? "POST", path: step.path.startsWith("/") ? step.path : base + step.path,
    body: step.body, runner: step.runner, credential: step.credential, team: step.team,
  }))));
  return new PlayerClient("http://127.0.0.1:" + server.address().port);
}

async function conflict(request, code) {
  const error = await request.catch(e => e);
  assert.ok(error instanceof ApiError);
  assert.equal(error.status, 409);
  assert.equal(error.code, code);
  return error.details;
}

test("draw and start require separate, refreshed confirmations", async t => {
  const api = await player(t, cases.organizer);
  for (const stale of [true, false]) {
    const review = await conflict(api.lockRegistration("cup"), "preflight_incomplete");
    const lock = api.lockRegistration("cup", {
      excludeTeamIds: review.blockers.map(b => b.teamId), reviewToken: review.reviewToken,
    });
    if (stale) await conflict(lock, "draw_changed");
    else assert.equal((await lock).preflightRequired, true);
  }
  await api.prepareWave("cup", 2, 3);
  for (const stale of [true, false]) {
    const review = await conflict(api.startWave("cup", 2, 3), "wave_controllers_not_ready");
    assert.equal(review.blockers[0].name, "Falcons");
    assert.equal(review.blockers[0].matchId, stale ? "old" : "replacement");
    const start = api.startWave("cup", 2, 3, review.overrideToken);
    if (stale) await conflict(start, "wave_changed");
    else assert.equal((await start).started, true);
  }
});

test("retest and key replacement are separate explicit requests", async t => {
  const api = await player(t, cases.entrant);
  assert.equal((await api.retryPreflight("cup")).controllers[0].preflight.status, "pending");
  await conflict(api.tournamentCredential("cup"), "credential_already_issued");
  assert.deepEqual(await api.tournamentCredential("cup", true), grant);
});

const scenarios = {
  follow: "reuses a replacement key across retired assignments and ignores age-only progress",
  legacy: "follows older servers without readiness fields",
  excluded: "retries a busy poll, reports the failed step and stops on exclusion without requesting a key",
};
for (const [mode, description] of Object.entries(scenarios)) {
  test(description, { timeout: 20000 }, async t => {
    const states = cases[mode];
    const read = response => ({ method: "GET", path: "participation", status: 200, response });
    const steps = [read(states[0])];
    if (mode === "excluded") steps.push({ ...read({ code: "server_busy" }), runner: "1", status: 503 });
    const replace = mode === "follow";
    let issued = false;
    for (const [i, state] of states.entries()) {
      steps.push({ ...read(state), runner: "1" });
      if (!state.matchId) continue;
      if (!issued) steps.push({ path: "credential", body: { replace }, status: 200, response: grant });
      issued = true;
      // The fixture retires between polling and upgrading. Rechecking it is an ordinary read.
      steps.push({ method: "GET", path: grant.controllerWebsocketPath, status: 409,
        team: grant.teamId, credential: grant.credential }, read(states[i + 1]));
    }
    const api = await player(t, steps);
    assert.deepEqual(await api.participation("cup"), states[0]);
    const progress = [], assignments = [];
    const result = await api.runTournament("cup", (_, state) => assignments.push(state.matchId), {
      replace, onProgress: state => progress.push(state), signal: AbortSignal.timeout(16000),
    });
    assert.deepEqual(assignments, states.filter(s => s.matchId).map(s => s.matchId));
    assert.deepEqual(progress, cases.expectedProgress[mode].map(index => states[index]));
    assert.deepEqual(result, states.at(-1));
  });
}

test("one tournament strategy resets before B and official setup", { timeout: 20000 }, async t => {
  const probes = [204, 409, 204, 409, 204, 410];
  const calls = [];
  const http = await serve(t, (req, res) => {
    assert.equal(req.method, "HEAD");
    assert.equal(req.headers["x-ptf-controller-credential"], grant.credential);
    res.writeHead(probes.shift() ?? 500).end();
  });
  const sockets = new WebSocketServer({ server: http });
  t.after(() => {
    for (const peer of sockets.clients) peer.terminate();
    sockets.close();
  });
  const fixtures = ["A", "B", "official"];
  const play = async () => {
    for (const name of fixtures) {
      const [peer] = await once(sockets, "connection");
      const next = async () => JSON.parse((await once(peer, "message"))[0]);
      const send = (type, payload, tick = 0) => peer.send(JSON.stringify({ type, sequence: 1, tick, payload }));
      assert.equal((await next()).payload.credential, grant.credential);
      send("welcome", { connectionId: name, role: "controller", teamId: "red", phase: "lobby" });
      send("match_config", { seed: 1, tickRateHz: 30, updateRateHz: 15, maxInputRateHz: 15,
        field: { width: 100, height: 60 }, teams: [{ id: "red", name }], terrain: [], roster: [] });
      const state = { phase: "lobby", scores: [], teams: [], units: [], flags: [] };
      send("state_snapshot", state);
      send("state_snapshot", state);
      for (const type of ["configure_team", "set_team_ready"]) {
        const command = await next();
        assert.equal(command.type, type);
        send("ack", { acknowledgedSequence: command.sequence, appliedTick: null });
      }
      send("state_snapshot", { ...state, phase: "running" }, 10);
      assert.equal((await next()).type, "unit_inputs");
      send("error", { code: "match_finished", message: "Finished", recoverable: true }, 10);
      await once(peer, "close");
    }
  };
  const bot = runBot({
    onReset(reason, ctx) { calls.push([reason, ctx.teamName, ctx.tick]); },
    setup(_, ctx) { calls.push(["setup", ctx.teamName, ctx.tick]); return { name: ctx.teamName }; },
    inputs() { return [{ unitId: "red-1", forward: 0, lateral: 0, turn: 0 }]; },
  }, { PTF_URL: "ws://127.0.0.1:" + http.address().port + grant.controllerWebsocketPath,
    PTF_CREDENTIAL: grant.credential, PTF_TEAM_ID: "red", PTF_ROLE: "tournament" });
  await Promise.all([play(), bot]);
  assert.deepEqual(probes, []);
  assert.deepEqual(calls, [["setup", "A", 0], ["match", "B", 0], ["setup", "B", 0],
    ["match", "official", 0], ["setup", "official", 0]]);
});
