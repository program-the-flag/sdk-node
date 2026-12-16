import { decode } from "@msgpack/msgpack";
import type { MatchPhase, StateSnapshot } from "./types.js";

const KEYFRAME = 1;
const DYNAMIC = 2;
const MAX_TEAMS = 8;
const MAX_UNITS = 200;
const LOCAL_MAX_UNITS = 400;
const MAX_FLAGS = 32;
const MAX_FRAME_BYTES = 512 * 1024;

interface StateIndex {
  teams: string[];
  units: Array<{ id: string; teamId: string; archetypeId: string }>;
  flags: Array<{ id: string; teamId: string }>;
}

export interface DecodedStateFrame {
  snapshot: StateSnapshot;
  tick: number;
  stateVersion: number;
  fresh: boolean;
  keyframe: boolean;
}

export class StateFrameDecoder {
  private baseline: { version: number; index: StateIndex } | null = null;
  private latestVersion = 0;
  private readonly maxUnits: number;

  constructor(localPractice = false) {
    this.maxUnits = localPractice ? LOCAL_MAX_UNITS : MAX_UNITS;
  }

  decode(data: ArrayBuffer): DecodedStateFrame | null {
    if (data.byteLength > MAX_FRAME_BYTES) invalid("frame size");
    const frame = array(decode(new Uint8Array(data), {
      maxArrayLength: this.maxUnits,
      maxMapLength: 0,
      maxStrLength: 256,
      maxBinLength: 0,
      maxExtLength: 0,
    }), 13);
    const [wireVersion, kind, rawVersion, rawBase, rawTick, rawPhase, rawIndex] = frame;
    if (!((wireVersion === 2 && frame.length === 11) || (wireVersion === 3 && frame.length === 12) || (wireVersion === 4 && frame.length === 13))) invalid("frame version");
    const stateVersion = integer(rawVersion, 1);
    const baseVersion = integer(rawBase);
    const tick = integer(rawTick);
    const phase = matchPhase(rawPhase);
    if (kind !== KEYFRAME && kind !== DYNAMIC) invalid("frame kind");
    if (kind === KEYFRAME ? baseVersion !== 0 : rawIndex !== null || baseVersion === 0 || baseVersion >= stateVersion) {
      invalid("keyframe reference");
    }

    const scores = array(frame[7], MAX_TEAMS).map((score) => integer(score, 0, 0xffff_ffff));
    const [rawClock, rawPickups] = wireVersion !== 2 ? tuple(frame[11], 2) : [null, scores.map(() => 0)];
    let clock: StateSnapshot["clock"] = null;
    if (rawClock !== null) {
      const [overtime, seconds] = tuple(rawClock, 2);
      clock = { overtime: boolean(overtime), secondsRemaining: integer(seconds, 0, 0xffff_ffff) };
    }
    const pickups = tuple(rawPickups, scores.length).map(n => integer(n, 0, 0xffff_ffff));
    const cooldowns = wireVersion === 4 ? tuple(frame[12], scores.length).map(n => integer(n, 0, 65535 * 60)) : [];
    const teams = array(frame[8], MAX_TEAMS).map((rawTeam) => {
      const [connected, connectionId, lastSequence] = tuple(rawTeam, 3);
      return {
        controllerConnected: boolean(connected),
        controllerConnectionId: connectionId === null ? null : identifier(connectionId),
        lastProcessedSequence: lastSequence === null ? null : integer(lastSequence),
      };
    });
    const unitRows = array(frame[9], this.maxUnits);
    const flagRows = array(frame[10], MAX_FLAGS);
    const units = unitRows.map((rawUnit) => {
      const [x, y, vx, vy, rotation, angularVelocity, jailed, carried, locked] = tuple(rawUnit, 9);
      const jailLocked = boolean(locked);
      if (jailLocked && jailed !== true) invalid("jail lock on a free unit");
      return {
        position: { x: finiteFloat(x), y: finiteFloat(y) },
        velocity: { x: finiteFloat(vx), y: finiteFloat(vy) },
        rotation: finiteFloat(rotation),
        angularVelocity: finiteFloat(angularVelocity),
        jailed: boolean(jailed),
        jailLocked,
        carried: carried === null ? null : integer(carried, 0, flagRows.length - 1),
      };
    });
    const flags = flagRows.map((rawFlag) => {
      const [x, y, carrier, atBase, captured] = tuple(rawFlag, 5);
      return {
        position: { x: finiteFloat(x), y: finiteFloat(y) },
        carrier: carrier === null ? null : integer(carrier, 0, unitRows.length - 1),
        atBase: boolean(atBase),
        captured: boolean(captured),
      };
    });
    if (scores.length !== teams.length) invalid("team row count");

    const index = kind === KEYFRAME
      ? parseIndex(rawIndex, this.maxUnits)
      : this.baseline?.version === baseVersion ? this.baseline.index : null;
    if (!index) return null;
    if (teams.length !== index.teams.length || units.length !== index.units.length || flags.length !== index.flags.length) {
      invalid("row count differs from keyframe");
    }

    const snapshot: StateSnapshot = {
      phase,
      clock,
      jailbreakCooldownTicks: Object.fromEntries(cooldowns.flatMap((left, i) => left ? [[index.teams[i]!, left]] : [])),
      scores: scores.map((score, i) => ({ teamId: index.teams[i]!, score, flagPickups: pickups[i]! })),
      teams: teams.map((team, i) => ({ teamId: index.teams[i]!, ...team })),
      units: units.map(({ carried, ...unit }, i) => ({
        ...index.units[i]!,
        ...unit,
        carryingFlagId: carried === null ? null : index.flags[carried]!.id,
      })),
      flags: flags.map(({ carrier, ...flag }, i) => ({
        ...index.flags[i]!,
        ...flag,
        carrierUnitId: carrier === null ? null : index.units[carrier]!.id,
      })),
    };

    if (kind === KEYFRAME && stateVersion >= (this.baseline?.version ?? 0)) {
      this.baseline = { version: stateVersion, index };
    }
    const fresh = stateVersion > this.latestVersion;
    if (fresh) this.latestVersion = stateVersion;
    return { snapshot, tick, stateVersion, fresh, keyframe: kind === KEYFRAME };
  }
}

function parseIndex(value: unknown, maxUnits: number): StateIndex {
  const [teamIds, unitIds, flagIds] = tuple(value, 3);
  const teams = array(teamIds, MAX_TEAMS).map(identifier);
  const units = array(unitIds, maxUnits).map((value) => {
    const [id, teamId, archetypeId] = tuple(value, 3).map(identifier);
    return { id: id!, teamId: teamId!, archetypeId: archetypeId! };
  });
  const flags = array(flagIds, MAX_FLAGS).map((value) => {
    const [id, teamId] = tuple(value, 2).map(identifier);
    return { id: id!, teamId: teamId! };
  });
  const knownTeams = new Set(teams);
  if (knownTeams.size !== teams.length ||
      new Set(units.map((unit) => unit.id)).size !== units.length ||
      new Set(flags.map((flag) => flag.id)).size !== flags.length ||
      units.some((unit) => !knownTeams.has(unit.teamId)) ||
      flags.some((flag) => !knownTeams.has(flag.teamId))) {
    invalid("identity table");
  }
  return { teams, units, flags };
}

function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) invalid("array");
  return value;
}

function tuple(value: unknown, size: number): unknown[] {
  const values = array(value, size);
  if (values.length !== size) invalid("tuple length");
  return values;
}

function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid("numeric field");
  return value;
}

function finiteFloat(value: unknown): number {
  return finite(Math.fround(finite(value)));
}

function integer(value: unknown, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  const number = finite(value);
  if (!Number.isSafeInteger(number) || number < minimum || number > maximum) invalid("integer field");
  return number;
}

function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalid("boolean field");
  return value;
}

function identifier(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) invalid("identifier");
  return value;
}

function matchPhase(value: unknown): MatchPhase {
  if (value !== "lobby" && value !== "running" && value !== "paused") invalid("phase");
  return value;
}

function invalid(field: string): never {
  throw new Error(`invalid binary state frame: ${field}`);
}
