import { runBot } from "@program-the-flag/node-sdk";
import { pathToFileURL } from "node:url";

const source = process.env.PTF_BOT_FILE;
const strategy = await import(source ? pathToFileURL(source).href : "./controller.mjs");

if (typeof strategy.inputs !== "function") throw new Error("The controller must export inputs()");
if (!process.argv.includes("--check")) await runBot(strategy, process.env);
