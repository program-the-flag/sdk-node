#!/usr/bin/env node
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { PlayerClient } from "../dist/index.js";

async function authenticate(player) {
  const account = await player.account();
  if (!account.enabled && account.signedIn) return;
  let secret = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!secret) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const lines = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) });
  const input = lines[Symbol.asyncIterator]();
  async function prompt(label, hidden = false) {
    secret = hidden;
    process.stdout.write(label);
    const answer = await input.next();
    if (hidden) process.stdout.write("\n");
    secret = false;
    if (answer.done) throw new Error("Input closed");
    return answer.value;
  }
  try {
    const signup = (await prompt("Sign in [Enter] or create an account [signup]: ")).trim() === "signup";
    const email = await prompt("Email: ");
    const password = await prompt("Password: ", true);
    if (signup) await player.signup(email, password, await prompt("Beta key: ", true));
    else await player.login(email, password);
  } finally {
    lines.close();
  }
}

function controls(state, teamId) {
  const unit = state.units.find(unit => unit.teamId === teamId);
  if (!unit || unit.jailed) return [];
  // Set turn to zero to drive straight on the next run.
  return [{ unitId: unit.id, forward: 0.5, lateral: 0, turn: 0.75 }];
}

function socketUrl(origin, path) {
  const url = new URL(path, origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

// A command copied from Games can connect with its team credential alone.
function browserReservation(id, origin) {
  const { PTF_URL, PTF_TEAM_ID, PTF_CREDENTIAL, PTF_WATCH_URL, PTF_TEAM_NAME } = process.env;
  if (!id || !PTF_URL || !PTF_TEAM_ID || !PTF_CREDENTIAL || !PTF_WATCH_URL) return;
  const path = `/ws/v2/matches/${id}/controller`;
  const watch = new URL(PTF_WATCH_URL);
  if (socketUrl(origin, path) !== PTF_URL || watch.origin !== new URL(origin).origin || !/^\/watch\/[a-f0-9]{64}$/.test(watch.pathname)) return;
  return { id, watchPath: watch.pathname, grant: {controllerWebsocketPath: path, teamId: PTF_TEAM_ID, credential: PTF_CREDENTIAL, name: PTF_TEAM_NAME} };
}

async function reserve(player, origin, id, replace) {
  if (!/^(?:[0-9a-f]{8}|[0-9a-f]{32})$/i.test(id ?? "")) throw new Error("Use the eight-character lobby ID from Games or the full ID.");
  const matches = (await player.listGames()).filter(g => g.gameType === "match" && g.gameId.startsWith(id.toLowerCase()));
  if (matches.length !== 1) throw new Error(matches.length ? "Ambiguous lobby ID. Use the full ID." : "Lobby not found. Check Games.");
  const [game] = matches;
  const slots = game.playerJoining;
  let grant;
  if (slots?.ownTeam) {
    const { PTF_URL, PTF_TEAM_ID, PTF_CREDENTIAL } = process.env;
    const path = `/ws/v2/matches/${game.gameId}/controller`;
    if (!replace && PTF_CREDENTIAL && PTF_TEAM_ID === slots.ownTeam.teamId && PTF_URL === socketUrl(origin, path)) {
      grant = { controllerWebsocketPath: path, teamId: PTF_TEAM_ID, credential: PTF_CREDENTIAL };
    } else if (replace) {
      grant = await player.resumeTeam(game.gameId, slots.ownTeam.claimId);
    } else throw new Error("You already reserved this team. Copy the launch command from Games, or pass --replace to revoke its key and disconnect its bot.");
  } else {
    const team = slots?.openTeams[0];
    if (slots?.phase !== "lobby" || !team) throw new Error("Lobby full or already started. Choose an open lobby in Games.");
    grant = await player.joinMatch(game.gameId, { name: process.env.PTF_TEAM_NAME, password: process.env.PTF_MATCH_PASSWORD });
  }
  return { grant, watchPath: game.watchPath ?? game.joinPath, id: game.gameId };
}

async function practiceMatch() {
  const args = process.argv.slice(2);
  const journey = args.find(arg => !arg.startsWith("--")) ?? "practice";
  if (!["host","practice","join"].includes(journey)) throw new Error("Usage: ptf-practice-match [host | practice | join LOBBY_ID] [--replace] [--guest-link]");
  const origin = process.env.PTF_SERVER_URL ?? "https://programtheflag.dev";
  const player = new PlayerClient(origin);
  player.onCapacityRetry = seconds => console.error(`Server is at capacity. Retrying in ${seconds}s.`);
  const duration = Number(process.env.PTF_MATCH_SECONDS ?? 0);
  if (!Number.isFinite(duration) || duration < 0) throw new Error("PTF_MATCH_SECONDS must be nonnegative");
  const lobbyId = args[args.indexOf("join") + 1];
  const saved = journey === "join" && !args.includes("--replace") && !args.includes("--guest-link") && browserReservation(lobbyId, origin);
  if (!saved) await authenticate(player);
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  let owned, host, bot, team, watchPath, id;
  const teamName = process.env.PTF_TEAM_NAME;
  try {
    if (journey === "practice") {
      owned = await player.createPractice({ mapId: "grass_field" });
      bot = player.practiceController(owned);
      team = "player";
      watchPath = owned.watchPath;
    } else {
      let grant;
      if (journey === "join") {
        ({grant, watchPath, id} = saved || await reserve(player, origin, lobbyId, args.includes("--replace")));
      } else {
        const config = await player.matchDefaults();
        config.teams[0].controllerType = "external";
        config.teams[1].controllerType = "cpu";
        owned = await player.createMatch({
          config, access: { visibility: "public" },
          claimTeam: { name: teamName },
        });
        id = owned.matchId;
        grant = owned.playerTeam;
        host = player.host(owned);
        watchPath = owned.watchPath;
      }
      bot = player.controller(grant);
      team = grant.teamId;
    }
    stop.signal.throwIfAborted();
    let scores = [];
    let started = false, running = false, nextInput = 0, interval = 100;
    for (const client of [host, bot].filter(Boolean)) {
      client.onError = error => {
        // A reset can return the arena to the lobby with an input still in flight.
        if (client === bot && error.details.recoverable && error.details.code === "invalid_phase") return;
        if (error.details.code === "rate_limited" && error.details.recoverable) nextInput = performance.now() + interval * 2;
        else stop.abort(new Error(error.message));
      };
      client.onClientError = error => stop.abort(error);
      client.onClose = () => stop.abort(new Error("Arena connection closed"));
    }
    bot.lobbySetup = state => {
      const scout = state.units.find(unit => unit.teamId === team);
      return { units: [{ unitId: scout.id, name: "Scout" }] };
    };
    bot.onConfig = cfg => {
      interval = 1000 / Math.min(20, cfg.maxInputRateHz);
      if (host && cfg.teamSetup?.[team]?.ready && !started) {
        started = true;
        host.startMatch();
      }
    };
    bot.onSnapshot = state => {
      if (state.phase !== "running") return;
      running = true;
      scores = state.scores;
      const now = performance.now();
      if (now >= nextInput) {
        nextInput = now + interval;
        bot.sendInputs(controls(state, team));
      }
    };
    if (host) await host.connect();
    await bot.connect();
    console.log(journey === "practice" ? "Watch practice:" : "Watch your match:", new URL(watchPath, origin).href);
    if (id && args.includes("--guest-link")) console.log("Single-use guest link:", await player.watchLink(id));
    while (!running) await delay(50, null, { signal: stop.signal });
    if (duration) await delay(duration * 1000, null, { signal: stop.signal });
    else await new Promise(resolve => { if (stop.signal.aborted) resolve(); else stop.signal.addEventListener("abort", resolve, {once:true}); });
    stop.signal.throwIfAborted();
    console.log("Final score:", scores.map(s => `${s.teamId} ${s.score}`).join(" · "));
  } catch (error) {
    if (stop.signal.reason?.name !== "AbortError") throw stop.signal.reason ?? error;
  } finally {
    bot?.close();
    host?.close();
    try {
      if (owned?.arenaId) await player.endPractice(owned.arenaId);
      if (owned?.matchId) await player.endMatch(owned.matchId);
    } finally {
      process.removeListener("SIGINT", interrupt);
      process.removeListener("SIGTERM", interrupt);
    }
  }
}
practiceMatch().catch(error => { console.error(error.message); process.exitCode = 1; });
