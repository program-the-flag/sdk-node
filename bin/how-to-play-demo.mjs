import { spawn } from "node:child_process";
import { ProgramTheFlagClient } from "@program-the-flag/node-sdk";
import { listenLocalPractice } from "@program-the-flag/node-sdk/local-practice";
import { controls } from "./capture-controls.mjs";

// The browser owns the arena. Our SDK listener accepts its one-use pairing code.
const bot = ProgramTheFlagClient.localPractice("how-to-play-demo");
let ready = false;
let lastInput = -Infinity;
bot.onSnapshot = state => {
  if (state.phase === "lobby" && !ready) {
    ready = true;
    bot.setTeamReady(true);
  }
  // Refresh controls as snapshots arrive, at most ten times per second.
  const now = performance.now();
  if (state.phase !== "running" || now - lastInput < 100) return;
  const runner = state.units.find(unit => unit.teamId === bot.teamId);
  if (runner) {
    bot.sendInputs([{ unitId: runner.id, ...controls(runner) }]);
    lastInput = now;
  }
};
bot.onEvent = event => {
  console.log(event.message);
  if (event.kind === "scored" && event.flagId) bot.close();
};
bot.onError = error => console.error(error.message);
const origin = process.env.PTF_LOCAL_ORIGIN ?? "https://programtheflag.dev";
const listener = await listenLocalPractice(bot, { origin });
console.log("Pairing code: " + listener.code);

// Keep the one-use code in the fragment so it stays out of HTTP requests.
const url = origin + "/documentation.html#demo?node=" + listener.code;
const browser = process.env.PTF_DEMO_BROWSER;
const [command, ...args] = browser ? [browser] : process.platform === "win32"
  ? ["rundll32.exe", "url.dll,FileProtocolHandler"]
  : [process.platform === "darwin" ? "open" : "xdg-open"];
const opener = spawn(command, [...args, url], { stdio: "inherit" });
const fallback = () => console.log("Open " + origin + "/documentation.html#demo and choose Connect manually.");
opener.on("error", fallback);
opener.on("exit", code => { if (code !== 0) fallback(); });
opener.unref();
