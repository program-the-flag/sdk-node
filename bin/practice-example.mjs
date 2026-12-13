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

async function practiceExample() {
  if (process.argv.length > 2) throw new Error("Usage: ptf-practice-example");
  const origin = process.env.PTF_SERVER_URL ?? "https://programtheflag.dev";
  const player = new PlayerClient(origin);
  player.onCapacityRetry = seconds => console.error(`Server is at capacity. Retrying in ${seconds}s.`);
  const duration = Number(process.env.PTF_MATCH_SECONDS ?? 0);
  if (!Number.isFinite(duration) || duration < 0) throw new Error("PTF_MATCH_SECONDS must be nonnegative");
  await authenticate(player);
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  let owned, bot;
  const team = "player";
  try {
    owned = await player.createPractice({ mapId: "grass_field" });
    bot = player.practiceController(owned);
    stop.signal.throwIfAborted();
    let scores = [];
    let running = false, nextInput = 0, interval = 100;
    bot.onError = error => {
      // A reset can return the arena to the lobby with an input still in flight.
      if (error.details.recoverable && error.details.code === "invalid_phase") return;
      if (error.details.code === "rate_limited" && error.details.recoverable) nextInput = performance.now() + interval * 2;
      else stop.abort(new Error(error.message));
    };
    bot.onClientError = error => stop.abort(error);
    bot.onClose = () => stop.abort(new Error("Arena connection closed"));
    bot.lobbySetup = state => {
      const scout = state.units.find(unit => unit.teamId === team);
      return { units: [{ unitId: scout.id, name: "Scout" }] };
    };
    bot.onConfig = cfg => {
      interval = 1000 / Math.min(20, cfg.maxInputRateHz);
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
    await bot.connect();
    console.log("Watch practice:", new URL(owned.watchPath, origin).href);
    while (!running) await delay(50, null, { signal: stop.signal });
    if (duration) await delay(duration * 1000, null, { signal: stop.signal });
    else await new Promise(resolve => { if (stop.signal.aborted) resolve(); else stop.signal.addEventListener("abort", resolve, {once:true}); });
    stop.signal.throwIfAborted();
    console.log("Final score:", scores.map(s => `${s.teamId} ${s.score}`).join(" · "));
  } catch (error) {
    if (stop.signal.reason?.name !== "AbortError") throw stop.signal.reason ?? error;
  } finally {
    bot?.close();
    try {
      if (owned?.arenaId) await player.endPractice(owned.arenaId);
    } finally {
      process.removeListener("SIGINT", interrupt);
      process.removeListener("SIGTERM", interrupt);
    }
  }
}
practiceExample().catch(error => { console.error(error.message); process.exitCode = 1; });
