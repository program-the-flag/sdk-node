import type { Envelope, ServerError } from "./types.js";

const MAX_CONTROL_CHARS = 512 * 1024;
const SERVER_TYPES = new Set(["welcome", "match_config", "state_snapshot", "game_event", "score_break", "ack", "error", "pong"]);

export function parseServerMessage(text: string, acceptMatchResult = false): Envelope<Record<string, unknown>> {
  if (text.length > MAX_CONTROL_CHARS) throw new Error("server control message is too large");
  const envelope: unknown = JSON.parse(text);
  if (!record(envelope) ||
      !integer(envelope.sequence, 1) || !integer(envelope.tick) ||
      typeof envelope.type !== "string" || !(SERVER_TYPES.has(envelope.type) || (acceptMatchResult && envelope.type === "match_result")) ||
      !record(envelope.payload)) {
    throw new Error("invalid server envelope");
  }
  const payload = envelope.payload;
  switch (envelope.type) {
    case "match_result":
      if ((payload.decision !== undefined && (typeof payload.decision !== "string" ||
          !["score", "sudden_death", "pickups", "random", "draw"].includes(payload.decision))) ||
          !Array.isArray(payload.teams) || payload.teams.length < 2 || payload.teams.length > 8 ||
          !payload.teams.every(team => record(team) && typeof team.id === "string" &&
            typeof team.name === "string" && typeof team.color === "string" && /^#[a-f0-9]{6}$/i.test(team.color) && integer(team.score) && team.score <= 0xffffffff) ||
          !(payload.winner === null || payload.teams.some(team => team.id === payload.winner)) ||
          !(payload.tournament === null || (record(payload.tournament) && typeof payload.tournament.title === "string" && typeof payload.tournament.bracketPath === "string"))) {
        throw new Error("invalid match result");
      }
      normalizePickups(payload.teams);
      break;
    case "welcome":
      if (typeof payload.connectionId !== "string" || payload.connectionId.length === 0 ||
          typeof payload.role !== "string" || !["host", "spectator", "controller", "practice"].includes(payload.role) ||
          !phase(payload.phase) || !(payload.teamId === null || typeof payload.teamId === "string")) {
        throw new Error("invalid welcome");
      }
      break;
    case "match_config":
      if (!integer(payload.seed) || !integer(payload.tickRateHz, 1) ||
          !integer(payload.updateRateHz, 1) || !integer(payload.maxInputRateHz, 1) ||
          (payload.jailbreakCooldownSeconds !== undefined &&
            (!integer(payload.jailbreakCooldownSeconds, 1) || payload.jailbreakCooldownSeconds > 65535)) ||
          (payload.jailLockSeconds !== undefined &&
            (typeof payload.jailLockSeconds !== "number" || !integer(payload.jailLockSeconds) || payload.jailLockSeconds > 65535)) ||
          !record(payload.field) || !Array.isArray(payload.teams) ||
          !Array.isArray(payload.roster) || !Array.isArray(payload.terrain)) {
        throw new Error("invalid match configuration");
      }
      break;
    case "state_snapshot":
      if (!phase(payload.phase) || !Array.isArray(payload.scores) || !Array.isArray(payload.teams) ||
          !Array.isArray(payload.units) || !Array.isArray(payload.flags)) {
        throw new Error("invalid state snapshot");
      }
      const teams = payload.teams;
      if (payload.jailbreakCooldownTicks === undefined) payload.jailbreakCooldownTicks = {};
      if (!record(payload.jailbreakCooldownTicks) || Object.entries(payload.jailbreakCooldownTicks).some(
        ([id, left]) => !integer(left, 1) || left > 65535 * 60 || !teams.some(
          (team: unknown) => record(team) && team.teamId === id))) throw new Error("invalid jailbreak cooldowns");
      payload.clock ??= null;
      if (payload.clock !== null && (!record(payload.clock) || typeof payload.clock.overtime !== "boolean" ||
          !integer(payload.clock.secondsRemaining) || payload.clock.secondsRemaining > 0xffffffff)) {
        throw new Error("invalid match clock");
      }
      normalizePickups(payload.scores);
      break;
    case "game_event":
      if (payload.kind === "jailbreak_cooldown_ended" &&
          (!integer(payload.rejailedCount) || payload.rejailedCount > 400)) throw new Error("invalid re-jail count");
      if (!integer(payload.eventId, 1) || typeof payload.kind !== "string" || typeof payload.message !== "string") {
        throw new Error("invalid game event");
      }
      break;
    case "score_break": {
      const { countdown } = payload;
      if (countdown !== null && (!record(countdown) ||
          !Array.isArray(countdown.teamIds) || countdown.teamIds.length < 1 || countdown.teamIds.length > 8 ||
          !countdown.teamIds.every((id) => typeof id === "string" && id.length > 0) ||
          !integer(countdown.secondsRemaining, 1) || countdown.secondsRemaining > 5 ||
          typeof countdown.resetsField !== "boolean")) {
        throw new Error("invalid score countdown");
      }
      break;
    }
    case "ack":
      if (!integer(payload.acknowledgedSequence) || !(payload.appliedTick == null || integer(payload.appliedTick))) {
        throw new Error("invalid acknowledgment");
      }
      break;
    case "error":
      parseServerError(payload);
      break;
    case "pong":
      if (typeof payload.nonce !== "string") throw new Error("invalid pong");
      break;
  }
  return { type: envelope.type, sequence: envelope.sequence, tick: envelope.tick, payload };
}

export function parseServerError(payload: Record<string, unknown>): ServerError {
  const { code, message, fieldPath, relatedSequence, recoverable } = payload;
  if (typeof code !== "string" || typeof message !== "string" || typeof recoverable !== "boolean" ||
      !(fieldPath == null || typeof fieldPath === "string") ||
      !(relatedSequence == null || integer(relatedSequence))) {
    throw new Error("invalid server error");
  }
  return { code, message, fieldPath, relatedSequence, recoverable };
}

function normalizePickups(scores: unknown[]): void {
  for (const score of scores) {
    if (!record(score)) throw new Error("invalid team score");
    if (score.flagPickups === undefined) score.flagPickups = 0;
    if (!integer(score.flagPickups) || score.flagPickups > 0xffffffff) throw new Error("invalid flag pickups");
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function integer(value: unknown, minimum = 0): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}

function phase(value: unknown): boolean {
  return value === "lobby" || value === "running" || value === "paused";
}
