import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { POT_COPY, Pot, type PotSize, type PotState } from '../../../src/shared/ui';

const STATES: PotState[] = [
  'idle',
  'loading',
  'saving',
  'burnt',
  'swap',
  'cooking',
  'celebrate',
  'gulp',
];
const SIZES: PotSize[] = ['hero', 'mini', 'rider'];

function mockReduceMotion(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
}

/** Lets the reduce-motion read resolve so the pot decides whether to animate. */
async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('Pot (PANELA.md)', () => {
  // Frozen clock: the animations start but never tick, so no updates land outside act().
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('is decorative by default: hidden from screen readers and never blocks touches (§7)', async () => {
    mockReduceMotion(false);
    render(<Pot state="idle" testID="pot" />);
    await settle();
    const pot = screen.getByTestId('pot', { includeHiddenElements: true });
    expect(pot.props.pointerEvents).toBe('none');
    expect(pot.props.accessibilityElementsHidden).toBe(true);
    expect(pot.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(screen.queryByRole('image')).toBeNull();
  });

  it('reads as one image when the screen gives it a label', async () => {
    mockReduceMotion(false);
    render(<Pot state="loading" accessibilityLabel="Preparando sua cozinha" testID="pot" />);
    await settle();
    expect(screen.getByRole('image', { name: 'Preparando sua cozinha' })).toBeTruthy();
    expect(screen.getByTestId('pot').props.pointerEvents).toBe('none');
  });

  it.each(SIZES.flatMap((size) => STATES.map((state) => [state, size] as const)))(
    'draws %s at %s size',
    async (state, size) => {
      mockReduceMotion(false);
      render(<Pot state={state} size={size} testID="pot" />);
      await settle();
      expect(screen.getByTestId('pot', { includeHiddenElements: true })).toBeTruthy();
    },
  );

  it('loops loading for as long as it lasts', async () => {
    mockReduceMotion(false);
    const loop = jest.spyOn(Animated, 'loop');
    render(<Pot state="loading" />);
    await settle();
    expect(loop.mock.calls.some(([, config]) => config?.iterations === -1)).toBe(true);
  });

  it('caps ambient loops so idle stops on its own (WCAG 2.2.2)', async () => {
    mockReduceMotion(false);
    const loop = jest.spyOn(Animated, 'loop');
    render(<Pot state="idle" />);
    await settle();
    expect(loop).toHaveBeenCalled();
    for (const [, config] of loop.mock.calls) expect(config?.iterations).toBeGreaterThan(0);
  });

  it.each(STATES)('holds a still pose for %s when reduce motion is on (§7)', async (state) => {
    mockReduceMotion(true);
    const loop = jest.spyOn(Animated, 'loop');
    const timing = jest.spyOn(Animated, 'timing');
    render(<Pot state={state} />);
    await settle();
    expect(loop).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
  });

  it('shares the error overline with every screen', () => {
    expect(POT_COPY.burntOverline).toBe('PANELA QUEIMADA');
  });
});
