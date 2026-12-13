// The tutorial starts on a straight lane with the flag directly to the right.
export function controls(unit) {
  if (!unit.carryingFlagId) {
    return { forward: 1, lateral: 0, turn: 0 };
  }

  // Brake after pickup. Ease off the reverse thrust as the runner slows.
  if (unit.velocity.x > 0.1) {
    return { forward: -Math.min(1, unit.velocity.x / 3), lateral: 0, turn: 0 };
  }

  // Face left (π radians). Wrap the error so it stays between −π and π.
  const difference = Math.PI - unit.rotation;
  const angle = Math.atan2(Math.sin(difference), Math.cos(difference));
  const turn = Math.max(-1, Math.min(1, 2 * angle - unit.angularVelocity));

  // Wait for the turn to settle, then use forward thrust to cross midfield.
  const facingHome = Math.abs(angle) < 0.05 && Math.abs(unit.angularVelocity) < 0.1;
  return { forward: facingHome ? 1 : 0, lateral: 0, turn };
}
