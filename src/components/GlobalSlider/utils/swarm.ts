// Shared timing for the pixel-wave effect.
//
// A card is split into a COLS x ROWS grid of pixels. When it opens, a SINE
// wave rolls across it (left → right): each pixel lifts off and rides a sine
// path out toward the camera and back. When it closes, the same happens on a
// COSINE wave rolling the other way (right → left).
//
// Both the card material (hides cells whose pixel is in flight) and the
// pixel material (flies them) evaluate tileTau() so the hand-off is exact.

import { uniform, vec2, float, fract, sin, cos, dot, clamp, floor, step, mix } from "three/tsl";
import type { NumberUniform } from "../types";

export const SWARM_COLS = 36;
export const SWARM_ROWS = 24;
export const SWARM_COUNT = SWARM_COLS * SWARM_ROWS;

export const WAVE_SPREAD = 0.6; // Portion of the timeline the wavefront takes to cross
export const TILE_FLIGHT = 0.4; // Portion each pixel spends in flight
export const WAVE_END = WAVE_SPREAD + TILE_FLIGHT + 0.05; // Progress at which every pixel is home

export const MODE_SINE = 0; // Open
export const MODE_COS = 1; // Close

export interface SwarmUniforms {
  progress: NumberUniform; // 0 → WAVE_END
  mode: NumberUniform; // MODE_SINE | MODE_COS
  cardId: NumberUniform; // Which card is waving (-1 = none)
}

export function createSwarmUniforms(): SwarmUniforms {
  return {
    progress: uniform(0) as unknown as NumberUniform,
    mode: uniform(MODE_SINE) as unknown as NumberUniform,
    cardId: uniform(-1) as unknown as NumberUniform,
  };
}

const GRID = () => vec2(SWARM_COLS, SWARM_ROWS);

// Deterministic per-cell random in [0, 1)
export const hash2 = (v: any) =>
  fract(sin(dot(v, vec2(12.9898, 78.233))).mul(43758.5453));

// Grid cell containing a panel-space point (origin at card centre)
export const cellFromPanel = (p: any, size: any) =>
  floor(clamp(p.div(size).add(0.5), 0.0, 0.9999).mul(GRID()));

// Cell centre in 0..1 card space (x right, y up)
export const cellUvOf = (cell: any) => cell.add(0.5).div(GRID());

// Pixel's own flight progress: 0 = home (not yet left), 0..1 = in flight,
// 1 = home again. The wavefront is itself a sine (open) or cosine (close)
// curve down the card, so it rolls across as a wave rather than a line.
export function tileTau(cell: any, swarm: SwarmUniforms) {
  const c = cellUvOf(cell);
  const ripple = Math.PI * 2 * 1.25;

  const sineFront = c.x.mul(0.8).add(sin(c.y.mul(ripple)).mul(0.5).add(0.5).mul(0.2));
  const cosFront = float(1.0).sub(c.x).mul(0.8).add(cos(c.y.mul(ripple)).mul(0.5).add(0.5).mul(0.2));
  const front = mix(sineFront, cosFront, swarm.mode);

  const delay = front.mul(WAVE_SPREAD).add(hash2(cell).mul(0.05));
  return clamp(swarm.progress.sub(delay).div(TILE_FLIGHT), 0.0, 1.0);
}

// 1 while the pixel is away from its card
export const inFlight = (tau: any) => step(0.0005, tau).mul(step(tau, 0.9995));
