import { createHash } from "node:crypto";
import { readFile, mkdir, mkdtemp, writeFile, rename, rm } from "node:fs/promises";
import { homedir, arch, platform } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const pins = Object.fromEntries((await readFile(join(root, "cli-release.properties"), "utf8"))
  .trim().split(/\r?\n/).map(line => line.split("=")));
const system = { darwin: "macos", win32: "windows", linux: "linux" }[platform()];
const asset = `ptf-${system}-${arch()}${system === "windows" ? ".exe" : ""}`;
const digest = pins[asset];
if (!/^[a-f0-9]{64}$/.test(digest ?? "")) throw Error(`No verified CLI build for ${asset} in this SDK`);
const dir = join(process.env.PTF_CLI_CACHE || join(homedir(), ".cache", "program-the-flag"), digest);
const target = join(dir, asset);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
async function verified() {
  try { return hash(await readFile(target)) === digest; }
  catch (err) { if (err.code === "ENOENT") return false; throw err; }
}
if (!await verified()) {
  await mkdir(dir, {recursive: true});
  const base = process.env.PTF_CLI_ASSETS || new URL("../cli-bin/", import.meta.url);
  const url = new URL(asset, base);
  let bytes;
  if (url.protocol === "file:") bytes = await readFile(url);
  else {
    const response = await fetch(url);
    if (!response.ok) throw Error(`CLI download failed: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (hash(bytes) !== digest) throw Error("CLI checksum mismatch");
  const scratch = await mkdtemp(join(dir, ".download-"));
  try {
    await writeFile(join(scratch, asset), bytes, {mode: 0o755});
    try { await rename(join(scratch, asset), target); }
    catch (err) { if (!await verified()) throw err; }
  } finally { await rm(scratch, {recursive:true, force:true}); }
}
const child = spawn(target, ["--controller", join(root, "bot/controller.mjs"), ...process.argv.slice(2)], {stdio:"inherit"});
child.on("exit", (code, signal) => { process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1); });
