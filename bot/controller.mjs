// Edit inputs and optional setup here. The SDK runner handles lobby phases and reconnects.
// From the SDK checkout, run npm run play -- bot test after edits.
// Optional hook: export function onReset(reason, context) { ... }
// The first lobby calls setup directly. Clear match memory on "match" before the next setup.
// "round" signals a field reset during play. The clock continues and setup is skipped.

// Use the assigned team ID to find our runners. The setup may also supply a custom team name.
// The SDK sends this formation in the lobby and signals ready after acknowledgement.
export function setup(state, { teamId, teamName, config }) {
  const runners = state.units.filter(unit => unit.teamId === teamId);
  const flag = state.flags.find(flag => flag.teamId !== teamId);
  // One runner can draw either side. Keep its assigned spawn and face the opposing flag.
  if (flag && runners.length === 1) {
    const [runner] = runners;
    return { name: teamName, units: [{ unitId: runner.id, startingRotation:
      Math.atan2(flag.position.y - runner.position.y, flag.position.x - runner.position.x) }] };
  }
  if (!flag || runners.length !== 2 || !fitsOpening(config)) return { name: teamName };

  // Stand just inside midfield, one runner at each end, looking at the enemy flag.
  const x = flag.position.x > 50 ? 48 : 52;
  const units = runners.map((unit, index) => {
    const y = index === 0 ? 5 : 55;
    return {
      unitId: unit.id, name: index === 0 ? "North" : "South",
      startingPosition: { x, y },
      startingRotation: Math.atan2(flag.position.y - y, flag.position.x - x),
    };
  });
  return { name: teamName, units };
}

// inputs runs only during play and resumes after pauses. Calls can skip ticks.
// Use context.tick or destructure elapsedSeconds below for timing (e.g. elapsedSeconds < 3).
// The simulation clock freezes during pauses and advances during score breaks.
export function inputs(state, { teamId, config }) {
  // Return one command per free unit on every call, even while waiting.
  // Set all three axes to zero for neutral units. [] skips the entire send.
  const home = config?.teams.find(team => team.id === teamId)?.territory;
  if (!home) return [];
  return state.units.filter(unit => unit.teamId === teamId && !unit.jailed).map(unit => {
    if (!unit.carryingFlagId) return { unitId: unit.id, forward: 1, lateral: 0, turn: 0 };
    const homeAngle = Math.atan2(home.y + home.height / 2 - unit.position.y,
      home.x + home.width / 2 - unit.position.x);
    return returnWithFlag(unit, homeAngle);
  });
}

function returnWithFlag(unit, homeAngle) {
  const error = headingError(unit, homeAngle);
  // Brake along the runner's nose until almost stationary, then turn in place.
  if (Math.abs(error) > Math.PI / 2 && Math.hypot(unit.velocity.x, unit.velocity.y) > 0.1) {
    const speedAhead = unit.velocity.x * Math.cos(unit.rotation) + unit.velocity.y * Math.sin(unit.rotation);
    return { unitId: unit.id, forward: -Math.max(0, Math.min(1, speedAhead)), lateral: 0, turn: 0 };
  }
  const facingHome = Math.abs(error) < 0.05 && Math.abs(unit.angularVelocity) < 0.1;
  return { unitId: unit.id, forward: facingHome ? 1 : 0, lateral: 0, turn: steer(unit, error) };
}

// Take the short turn across ±π and ease off as the heading settles.
function headingError(unit, target) {
  const difference = target - unit.rotation;
  return Math.atan2(Math.sin(difference), Math.cos(difference));
}
function steer(unit, error) {
  return Math.max(-1, Math.min(1, 2 * error - unit.angularVelocity));
}

// Other maps and larger rosters can use their ordinary starting formation.
function fitsOpening(config) {
  const map = config?.map;
  return map?.symmetryAxis === "vertical" && map.field.width === 100 && map.field.height === 60
    && map.terrain.length === 0 && map.home.jail.x + map.home.jail.width < 45
    && map.home.flags.every(flag => flag.position.x + map.flagZoneRadius < 45)
    && config.roster.every(type => type.radius <= 2);
}
