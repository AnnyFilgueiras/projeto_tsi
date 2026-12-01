import {
  POT_STATES,
  type PotSize,
  type PotState,
  ambientIterations,
  loadingCycleMs,
  partsFor,
  potStateFor,
  restingPose,
  swapDurationMs,
} from '../../../src/shared/ui/pot';
import { MOTION_AMBIENT_MAX_MS } from '../../../src/shared/ui/motion';

const ALL_STATES: PotState[] = [
  'idle',
  'loading',
  'saving',
  'burnt',
  'swap',
  'cooking',
  'celebrate',
  'gulp',
];
const SMALL_SIZES: PotSize[] = ['mini', 'rider'];

describe('POT_STATES (PANELA.md §3)', () => {
  it('describes every state', () => {
    expect(Object.keys(POT_STATES).sort()).toEqual([...ALL_STATES].sort());
  });

  it('only loading and saving loop for as long as they last (WCAG 2.2.2 exception)', () => {
    const continuous = ALL_STATES.filter((s) => POT_STATES[s].loop === 'continuous');
    expect(continuous.sort()).toEqual(['loading', 'saving']);
  });

  it('burnt darkens the base, tilts the lid, puffs smoke and keeps a low flame', () => {
    expect(POT_STATES.burnt).toMatchObject({
      lid: 'tilt',
      smoke: true,
      burn: true,
      flame: 'low',
      mitt: 'off',
    });
  });

  it('loading lifts the lid with the mitt, lights the flame and lets out 3 wisps', () => {
    expect(POT_STATES.loading).toMatchObject({ lid: 'lift', steam: 3, flame: 'lit', mitt: 'lift' });
  });

  it('swap is the only state where the mitt drags the pot', () => {
    expect(ALL_STATES.filter((s) => POT_STATES[s].mitt === 'drag')).toEqual(['swap']);
  });
});

describe('partsFor', () => {
  it('returns the table row unchanged for the hero size', () => {
    for (const state of ALL_STATES) expect(partsFor(state, 'hero')).toEqual(POT_STATES[state]);
  });

  it.each(SMALL_SIZES)('never draws flame or mitt at %s size (§2)', (size) => {
    for (const state of ALL_STATES) {
      const parts = partsFor(state, size);
      expect(parts.flame).toBe('off');
      expect(parts.mitt).toBe('off');
    }
  });

  it.each(SMALL_SIZES)('plays saving when asked for loading at %s size', (size) => {
    expect(partsFor('loading', size)).toEqual(partsFor('saving', size));
  });
});

describe('potStateFor (§4)', () => {
  it.each([
    ['idle', 'idle'],
    ['busy', 'loading'],
    ['offline', 'burnt'],
    ['failed', 'burnt'],
  ] as const)('%s → %s', (status, state) => {
    expect(potStateFor(status)).toBe(state);
  });
});

describe('restingPose (reduced motion, §7)', () => {
  it('holds the lid up with steam while loading', () => {
    const pose = restingPose('loading', 'hero');
    expect(pose.lidY).toBe(-24);
    expect(pose.steam).toBeGreaterThan(0);
    expect(pose.mitt).toBe('on-lid');
  });

  it('holds the mini lid slightly up while saving', () => {
    expect(restingPose('loading', 'mini')).toEqual(restingPose('saving', 'mini'));
    expect(restingPose('saving', 'mini').lidY).toBe(-6);
  });

  it('holds the lid aside with still smoke when burnt', () => {
    const pose = restingPose('burnt', 'hero');
    expect(pose.lidPivot).toBe('left');
    expect(pose.lidTilt).toBeLessThan(0);
    expect(pose.smoke).toBeGreaterThan(0);
    expect(pose.burn).toBe(1);
  });

  it('shows a fresh, closed pot for idle, swap and gulp', () => {
    const idle = restingPose('idle', 'hero');
    expect(idle).toMatchObject({ lidY: 0, lidTilt: 0, steam: 0, smoke: 0, burn: 0, flame: 0 });
    expect(restingPose('swap', 'hero')).toEqual(idle);
    expect(restingPose('gulp', 'hero')).toEqual(idle);
  });

  it.each(SMALL_SIZES)('never shows the mitt or flame at %s size', (size) => {
    for (const state of ALL_STATES) {
      const pose = restingPose(state, size);
      expect(pose.mitt).toBe('away');
      expect(pose.flame).toBe(0);
    }
  });
});

describe('timing helpers (§3, §5, §8)', () => {
  it('uses the 3.4 s mitt cycle on the hero and the 1.4 s saving cycle on small pots', () => {
    expect(loadingCycleMs('hero')).toBe(3400);
    expect(loadingCycleMs('mini')).toBe(1400);
    expect(loadingCycleMs('rider')).toBe(1400);
  });

  it('swaps in 2.0 s on the hero and 1.2 s on small pots', () => {
    expect(swapDurationMs('hero')).toBe(2000);
    expect(swapDurationMs('mini')).toBe(1200);
    expect(swapDurationMs('rider')).toBe(1200);
  });

  it.each([
    [3600, 0],
    [1200, 0],
    [2000, 2500],
    [2000, 1500],
    [700, 0],
  ])('ambient loops of %i ms (delay %i ms) end within the 5 s ceiling', (cycle, delay) => {
    const n = ambientIterations(cycle, delay);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(delay + n * cycle).toBeLessThanOrEqual(MOTION_AMBIENT_MAX_MS);
  });

  it('still plays once when a single cycle is longer than the ceiling', () => {
    expect(ambientIterations(6000)).toBe(1);
  });
});
