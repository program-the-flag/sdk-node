import { ProgramTheFlagClient, type StateSnapshot, type UnitInput } from "./index.js";

const runtime = (
  globalThis as typeof globalThis & { process?: { env: Record<string, string | undefined>; argv: string[] } }
).process;
const environment = runtime?.env ?? {};
const url = environment.PTF_URL;
const credential = environment.PTF_CREDENTIAL;
const local = environment.PTF_ROLE === "local" || runtime?.argv.includes("--local-practice");
if (!local && (!url || !credential)) {
  throw new Error("Set PTF_URL and PTF_CREDENTIAL to the values issued by the match host");
}
if (environment.PTF_ROLE !== "practice" && !environment.PTF_TEAM_ID) throw new Error("Set PTF_TEAM_ID from the controller grant");
const options = {
  url: url ?? "",
  credential: credential ?? "",
  clientName: "circle-demo",
};
const client = new ProgramTheFlagClient(environment.PTF_ROLE === "practice"
  ? { ...options, role: "practice" }
  : { ...options, teamId: environment.PTF_TEAM_ID! });

let readySent = false;
let nextInput = 0, interval = 100;
client.onConfig = (config) => {
  interval = 1000 / Math.min(20, config.maxInputRateHz);
};
client.onEvent = (event) => console.log(`[${event.kind}] ${event.message}`);
client.onError = (error) => console.error(error.message);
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
  if (snapshot.phase === "running" && now >= nextInput) {
    nextInput = now + interval;
    client.sendInputs(controls(snapshot, client.teamId));
  }
};

if (local) {
  const { listenLocalPractice } = await import("../bin/local-practice.mjs");
  if (!environment.PTF_LOCAL_INVITE) throw new Error("Open Local Practice and run the command shown for your team.");
  await listenLocalPractice(client, { origin: environment.PTF_LOCAL_ORIGIN, invite: environment.PTF_LOCAL_INVITE, teamId: client.teamId });
  console.log("Listening for browser");
} else if (url && credential && new URL(url).pathname.startsWith("/ws/v2/tournaments/")) {
  const statusUrl = new URL(url);
  statusUrl.protocol = statusUrl.protocol === "wss:" ? "https:" : "http:";
  const headers = { "x-ptf-team-id": encodeURIComponent(client.teamId), "x-ptf-controller-credential": credential };
  for (;;) {
    const response = await fetch(statusUrl, { method: "HEAD", headers, redirect: "error" });
    if (response.status === 410) break;
    if (response.ok) {
      readySent = false;
      const closed = new Promise<void>((resolve) => { client.onClose = resolve; });
      try { await client.connect(); await closed; } catch (error) { console.error(error); }
    } else if (response.status !== 409 && response.status !== 503) {
      throw new Error(`Tournament connection failed (HTTP ${response.status})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
} else {
  await client.connect();
  console.log(`Controlling team '${client.teamId}'. Press Ctrl-C to stop.`);
}

function controls(state: StateSnapshot, teamId: string): UnitInput[] {
  const unit = state.units.find(unit => unit.teamId === teamId);
  if (!unit || unit.jailed) return [];
  return [{ unitId: unit.id, forward: 0.5, lateral: 0, turn: 0.75 }];
}
