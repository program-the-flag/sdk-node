// Run two copies from separate accounts. See PLAYER_GUIDE.md.
import { PlayerClient } from "@program-the-flag/node-sdk";
import { setTimeout as sleep } from "node:timers/promises";

function setting(key) {
  if (!process.env[key]) throw Error("Set " + key);
  return process.env[key];
}
const api = new PlayerClient(setting("PTF_SERVER_URL"));
const password = setting("PTF_GAME_PASSWORD");
const access = { visibility: "private", password };
await api.login(setting("PTF_EMAIL"), setting("PTF_PASSWORD"));

// Apply these handlers before connecting, including on each new fixture.
function steer(bot, teamId) {
  let period, next = 0;
  bot.lobbySetup = () => ({ units: [] });
  bot.onConfig = config => { period = 1000 / config.maxInputRateHz; };
  bot.onSnapshot = state => {
    const now = performance.now();
    if (state.phase !== "running" || !period || now < next) return;
    next = now + period;
    bot.sendInputs(state.units.filter(u => u.teamId === teamId && !u.jailed)
      .map(u => ({ unitId: u.id, forward: 1, lateral: 0, turn: 0 })));
  };
}

async function join(id, name) {
  const grant = await api.joinMatch(id, { name, password });
  const bot = api.controller(grant);
  steer(bot, grant.teamId);
  const closed = new Promise(resolve => { bot.onClose = resolve; });
  await bot.connect();
  await closed;
}

async function host() {
  const config = await api.matchDefaults();
  for (const team of config.teams) team.controllerType = "external";
  const match = await api.createMatch({ access, config });
  const host = api.host(match);
  try {
    let started = false;
    const ready = new Promise(resolve => {
      host.onConfig = cfg => {
        if (cfg.teams.every(t => cfg.teamSetup?.[t.id]?.ready)) resolve();
      };
    });
    await host.connect();
    console.log("Match", match.matchId);
    // Keep serving host messages while the first player waits for the second.
    const play = join(match.matchId, "Home");
    const start = async () => {
      await ready;
      host.startMatch();
      started = true;
      await sleep(10000);
    };
    await Promise.race([play, start()]);
    if (started) console.log("Practice match complete");
  } finally {
    host.close();
    await api.endMatch(match.matchId);
  }
}

async function enter(id, name, signal) {
  const { grant } = await api.unlockTournament(id, password);
  await api.enterEvent(id, name, grant);
  await api.runTournament(id, (bot, fixture) => steer(bot, fixture.teamId),
    { signal, onProgress: state => console.log(state.status) });
}

async function organize() {
  const stages = ["Groups", "Quarter-finals", "Semi-finals", "Final"].map(name => ({ name }));
  const { id } = await api.createTournament({ access, event: { title: "Two-team cup", stages } });
  console.log("Cup", id);
  // Two entrants draw a single final. Only start after both setups are accepted.
  const abort = new AbortController();
  const draw = async () => {
    // Bound both waits and identify the entrants who need attention.
    let deadline = Date.now() + 120_000;
    const wait = async (label, rows) => {
      if (Date.now() >= deadline) throw Error(label + " · " + (rows.map(r => r.name).join(", ") || "waiting for entrants"));
      await sleep(500);
    };
    for (;;) {
      abort.signal.throwIfAborted();
      const detail = await api.tournament(id);
      const pending = detail.preflightRequired ? (detail.controllers ?? detail.tournament.config.teams).filter(c => c.preflight?.status !== "passed") : [];
      if (detail.tournament.config.teams.length >= 2 && !pending.length) break;
      await wait("Pre-flight timed out", pending);
    }
    const { stage, fixtures } = (await api.lockRegistration(id)).activeWave;
    await api.prepareWave(id, stage, fixtures[0]);
    deadline = Date.now() + 120_000;
    for (;;) {
      abort.signal.throwIfAborted();
      const detail = await api.tournament(id);
      const fixture = detail.liveFixtures[0];
      if (fixture?.readyTeams == null) {
        await api.deleteTournament(id);
        throw Error("The server did not report fixture readiness. Example cup closed.");
      }
      if (fixture.readyTeams === 2) break;
      await wait("Ready timed out", (detail.controllers ?? detail.tournament.config.teams).filter(c => c.lobby !== "ready"));
    }
    await api.startWave(id, stage, fixtures[0]);
  };
  try { await Promise.all([enter(id, "Home", abort.signal), draw()]); }
  finally { abort.abort(); }
}

switch (process.argv[2]) {
  case "host": await host(); break;
  case "join": await join(setting("PTF_GAME_ID"), "Away"); break;
  case "organize": await organize(); break;
  case "enter": await enter(setting("PTF_GAME_ID"), "Away"); break;
  default: throw Error("Choose host, join, organize or enter");
}
