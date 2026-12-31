/** A flake of the snow: where it starts, how big it is and how it falls. */
export interface Flake {
  /** Where it starts, as shares of the width and the height. */
  x: number;
  y: number;
  /** Its radius in px. */
  radius: number;
  /** How much of the height it falls in a second. */
  speed: number;
  /** Where in its sway it starts, in radians. */
  phase: number;
}

/** How far a flake sways to each side, as a share of the width. */
const SWAY = 0.012;
/** One radian of the sway, in ms: a sway there and back takes some 16 seconds. */
const SWAY_MS = 2600;

export function makeFlakes(count: number, random: () => number = Math.random): Flake[] {
  return Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    radius: 0.6 + random() * 1.8,
    speed: 0.012 + random() * 0.03,
    phase: random() * Math.PI * 2,
  }));
}

/** Where the flake is after so long, in px: it falls out of the picture and comes in again at the top. */
export function flakeAt(flake: Flake, timeMs: number, width: number, height: number): { x: number; y: number } {
  const fallen = (flake.y + (timeMs / 1000) * flake.speed) % 1;
  return {
    x: (flake.x + Math.sin(timeMs / SWAY_MS + flake.phase) * SWAY) * width,
    // from just above the top to just under the bottom, so that it is not seen to jump
    y: fallen * (height + 2 * flake.radius) - flake.radius,
  };
}

/** How solid a flake is: the small ones are the far ones. */
export function flakeAlpha(flake: Flake): number {
  return Math.min(1, 0.25 + flake.radius / 3.2);
}

/** Fewer flakes on a narrow screen. */
export function flakeCount(width: number): number {
  return width < 761 ? 40 : 70;
}
