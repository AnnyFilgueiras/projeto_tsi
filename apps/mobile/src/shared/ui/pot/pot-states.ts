import { POT_MOTION } from './pot-motion';

/**
 * The pot's "style sheet" (PANELA.md §3): screens only say which state the pot is in; this table
 * says what each named part does in that state, and `Pot` plays it.
 */
export type PotState =
  | 'idle' // resting: the lid breathes 1–2 px
  | 'loading' // hero: the mitt lifts the lid and steam escapes; small pots play `saving`
  | 'saving' // small pots: the lid peeks up and down with steam
  | 'burnt' // any error: base darkens, lid slips aside, smoke, low flame
  | 'swap' // after "Tentar novamente": the burnt pot leaves right, a fresh one enters left
  | 'cooking' // recipe step by step: light steam
  | 'celebrate' // lid hops and steam follows (confetti belongs to the screen)
  | 'gulp'; // receives something (flag, dish): lid opens and closes with a bounce, once

/** hero: onboarding and empty/error states; mini: footers and cards; rider: step bar. */
export type PotSize = 'hero' | 'mini' | 'rider';

/** Server-facing status the screens already track (§4). */
export type PotStatus = 'idle' | 'busy' | 'offline' | 'failed';

export type PotLidMotion =
  'breathe' | 'lift' | 'peek' | 'tilt' | 'restore' | 'still' | 'hop' | 'gulp';

/**
 * - `ambient`: decorative, capped at ~5 s (WCAG 2.2.2), then holds its resting pose.
 * - `continuous`: shows work in progress, loops while the state lasts (the only exception).
 * - `once`: a single gesture.
 */
export type PotLoop = 'ambient' | 'continuous' | 'once';

export interface PotParts {
  readonly lid: PotLidMotion;
  /** Number of steam wisps (0 = none). */
  readonly steam: 0 | 2 | 3;
  readonly smoke: boolean;
  /** Toasted base visible (swap starts burnt and clears when the fresh pot comes in). */
  readonly burn: boolean;
  readonly flame: 'off' | 'lit' | 'low';
  readonly mitt: 'off' | 'lift' | 'drag';
  readonly loop: PotLoop;
}

export const POT_STATES: Readonly<Record<PotState, PotParts>> = {
  idle: {
    lid: 'breathe',
    steam: 0,
    smoke: false,
    burn: false,
    flame: 'off',
    mitt: 'off',
    loop: 'ambient',
  },
  loading: {
    lid: 'lift',
    steam: 3,
    smoke: false,
    burn: false,
    flame: 'lit',
    mitt: 'lift',
    loop: 'continuous',
  },
  saving: {
    lid: 'peek',
    steam: 2,
    smoke: false,
    burn: false,
    flame: 'off',
    mitt: 'off',
    loop: 'continuous',
  },
  burnt: {
    lid: 'tilt',
    steam: 0,
    smoke: true,
    burn: true,
    flame: 'low',
    mitt: 'off',
    loop: 'ambient',
  },
  swap: {
    lid: 'restore',
    steam: 0,
    smoke: true,
    burn: true,
    flame: 'off',
    mitt: 'drag',
    loop: 'once',
  },
  cooking: {
    lid: 'still',
    steam: 2,
    smoke: false,
    burn: false,
    flame: 'off',
    mitt: 'off',
    loop: 'ambient',
  },
  celebrate: {
    lid: 'hop',
    steam: 3,
    smoke: false,
    burn: false,
    flame: 'off',
    mitt: 'off',
    loop: 'once',
  },
  gulp: {
    lid: 'gulp',
    steam: 0,
    smoke: false,
    burn: false,
    flame: 'off',
    mitt: 'off',
    loop: 'once',
  },
};

/** The table row for a state at a size: stove flame and mitt only exist on the hero (§2). */
export function partsFor(state: PotState, size: PotSize): PotParts {
  if (size === 'hero') return POT_STATES[state];
  const parts = POT_STATES[state === 'loading' ? 'saving' : state];
  return { ...parts, flame: 'off', mitt: 'off' };
}

/** Single mapping from server status to pot state, so screens never invent their own (§4). */
export function potStateFor(status: PotStatus): PotState {
  if (status === 'busy') return 'loading';
  // Offline and failure share the same scene: the pot burned.
  if (status === 'offline' || status === 'failed') return 'burnt';
  return 'idle';
}

/** A still frame of the pot; opacities and flame scale are 0–1, distances in viewBox units. */
export interface PotPose {
  readonly lidX: number;
  readonly lidY: number;
  readonly lidTilt: number;
  /** `left` = hinge on the rim's left edge (burnt lid slipping aside). */
  readonly lidPivot: 'center' | 'left';
  readonly steam: number;
  readonly smoke: number;
  readonly burn: number;
  readonly flame: number;
  readonly mitt: 'away' | 'on-lid';
}

const CLOSED: PotPose = {
  lidX: 0,
  lidY: 0,
  lidTilt: 0,
  lidPivot: 'center',
  steam: 0,
  smoke: 0,
  burn: 0,
  flame: 0,
  mitt: 'away',
};

/**
 * One telling pose per state, shown when the system asks to reduce motion (§7) and held once an
 * ambient loop reaches its ceiling: lid up while loading, lid aside with still smoke when burnt.
 */
export function restingPose(state: PotState, size: PotSize): PotPose {
  const parts = partsFor(state, size);
  const hero = size === 'hero';
  switch (parts.lid) {
    case 'lift':
      return {
        ...CLOSED,
        lidY: -POT_MOTION.lidLift,
        steam: 0.8,
        flame: 1,
        mitt: hero ? 'on-lid' : 'away',
      };
    case 'peek':
      return { ...CLOSED, lidY: -POT_MOTION.savingLift, steam: 0.5 };
    case 'tilt':
      return {
        ...CLOSED,
        lidX: hero ? 8 : 2,
        lidY: hero ? -2 : 0,
        lidTilt: POT_MOTION.burntTilt[size],
        lidPivot: 'left',
        smoke: hero ? 0.35 : 0.5,
        burn: 1,
        flame: parts.flame === 'low' ? 0.7 : 0,
      };
    case 'still':
    case 'hop':
      return { ...CLOSED, steam: 0.5 };
    default:
      // idle, swap (ends on a fresh pot) and gulp (ends closed) all rest closed.
      return CLOSED;
  }
}
