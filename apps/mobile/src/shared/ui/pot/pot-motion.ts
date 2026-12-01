import { MOTION_AMBIENT_MAX_MS } from '../motion';
import type { PotSize } from './pot-states';

/**
 * Durations, distances and angles of the pot illustration (PANELA.md §3 and §5), copied from the
 * UX-02 prototypes so the app and the prototypes stay in step. Distances are in the units of the
 * drawing they apply to: the hero pot (viewBox 0 0 320 300) or the simpler mini pot used by
 * `mini` and `rider` (viewBox 0 0 64 56), which stays legible at 28–56 dp.
 */
export const POT_MOTION = {
  /** Mitt reaches, lifts the lid, puts it back and leaves (hero loading). */
  loadingCycleMs: 3400,
  /** Lid peeks up and down (mini/rider saving). */
  savingCycleMs: 1400,
  breatheMs: 3600,
  /** One flame flicker there and back. */
  flickerMs: 1000,
  burntFlickerMs: 1200,
  /** One smoke puff rising and fading. */
  smokePuffMs: 2000,
  /** Gap between puffs ("baforadas a cada 0,5 s"). */
  smokeStaggerMs: 500,
  burnDarkenMs: 1000,
  steamStaggerMs: 150,
  cookingSteamMs: 1800,
  celebrateMs: 1200,
  gulpMs: 700,
  /** Lid settling after a state change (springy ease in the prototype, 0.6 s). */
  lidSettleMs: 600,
  swapMs: { hero: 2000, mini: 1200, rider: 1200 } as Record<PotSize, number>,
  /** Hero only: the mitt lifts the lid. */
  lidLift: 24,
  lidLiftTilt: -3,
  /** Mini only: the lid peeks while saving. */
  savingLift: 6,
  savingTilt: -5,
  burntTilt: { hero: -9, mini: -12, rider: -12 } as Record<PotSize, number>,
  breathe: { hero: 2, mini: 1, rider: 1 } as Record<PotSize, number>,
  celebrateHop: { hero: 16, mini: 4, rider: 4 } as Record<PotSize, number>,
  // PANELA §3 gives the mini numbers (9 units, −8°); the hero opens as wide as when loading.
  gulpLift: { hero: 24, mini: 9, rider: 9 } as Record<PotSize, number>,
  gulpTilt: -8,
  /** Steam wisp start and end offsets. */
  steamFrom: { hero: 14, mini: 4, rider: 4 } as Record<PotSize, number>,
  steamTo: { hero: -26, mini: -10, rider: -10 } as Record<PotSize, number>,
  /** How far a smoke puff drifts (x, y) while it grows from `smokeScale[0]` to `[1]`. */
  smokeDrift: { hero: [-18, -96], mini: [-4, -22], rider: [-4, -22] } as Record<
    PotSize,
    readonly [number, number]
  >,
  smokeScale: { hero: [0.4, 2], mini: [0.5, 1.8], rider: [0.5, 1.8] } as Record<
    PotSize,
    readonly [number, number]
  >,
  /** How far the old pot travels off screen during swap. */
  swapTravel: { hero: 330, mini: 70, rider: 70 } as Record<PotSize, number>,
} as const;

export function loadingCycleMs(size: PotSize): number {
  return size === 'hero' ? POT_MOTION.loadingCycleMs : POT_MOTION.savingCycleMs;
}

export function swapDurationMs(size: PotSize): number {
  return POT_MOTION.swapMs[size];
}

/**
 * How many times an ambient loop may repeat so that `delayMs + n × cycleMs` stays within the
 * 5 s ceiling (WCAG 2.2.2). Always at least one pass, so the state is still shown once.
 */
export function ambientIterations(cycleMs: number, delayMs = 0): number {
  return Math.max(1, Math.floor((MOTION_AMBIENT_MAX_MS - delayMs) / cycleMs));
}
