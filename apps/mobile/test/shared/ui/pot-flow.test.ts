import { act, renderHook } from '@testing-library/react-native';
import { type PotSize, type PotStatus, usePotFlow } from '../../../src/shared/ui/pot';

function setup(initial: PotStatus, size: PotSize = 'hero') {
  return renderHook(({ status }: { status: PotStatus }) => usePotFlow(status, { size }), {
    initialProps: { status: initial },
  });
}

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe('usePotFlow (PANELA.md §5)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('maps the status straight through when nothing is in motion', () => {
    const { result, rerender } = setup('idle');
    expect(result.current.state).toBe('idle');
    rerender({ status: 'failed' });
    expect(result.current.state).toBe('burnt');
    rerender({ status: 'busy' });
    expect(result.current.state).toBe('loading');
  });

  it('does not burn mid-gesture: waits for the current 3.4 s loading cycle to end', () => {
    const { result, rerender } = setup('busy');
    advance(1000);
    rerender({ status: 'offline' });
    advance(2399);
    expect(result.current.state).toBe('loading');
    advance(1);
    expect(result.current.state).toBe('burnt');
  });

  it('waits for the 1.4 s saving cycle on a mini pot', () => {
    const { result, rerender } = setup('busy', 'mini');
    advance(2000); // second cycle, 600 ms in
    rerender({ status: 'failed' });
    advance(799);
    expect(result.current.state).toBe('loading');
    advance(1);
    expect(result.current.state).toBe('burnt');
  });

  it('follows the latest status if it changes again while waiting', () => {
    const { result, rerender } = setup('busy');
    rerender({ status: 'failed' });
    advance(1000);
    rerender({ status: 'idle' });
    advance(2400);
    expect(result.current.state).toBe('idle');
  });

  it('stays loading if the status goes back to busy before the cycle ends', () => {
    const { result, rerender } = setup('busy');
    rerender({ status: 'failed' });
    advance(1000);
    rerender({ status: 'busy' });
    advance(5000);
    expect(result.current.state).toBe('loading');
  });

  it.each([
    ['hero', 2000],
    ['mini', 1200],
  ] as const)('retry swaps the %s pot for %i ms and then loads', (size, swapMs) => {
    const { result, rerender } = setup('failed', size);
    act(() => result.current.retry());
    expect(result.current.state).toBe('swap');
    rerender({ status: 'busy' });
    advance(swapMs - 1);
    expect(result.current.state).toBe('swap');
    advance(1);
    expect(result.current.state).toBe('loading');
  });

  it('after the swap, a request that failed again burns only at the end of a full cycle', () => {
    const { result } = setup('failed');
    act(() => result.current.retry());
    advance(2000);
    expect(result.current.state).toBe('loading');
    advance(3399);
    expect(result.current.state).toBe('loading');
    advance(1);
    expect(result.current.state).toBe('burnt');
  });

  it('ignores retry when the pot is not burnt', () => {
    const { result } = setup('idle');
    act(() => result.current.retry());
    expect(result.current.state).toBe('idle');
  });

  it('cancels pending timers on unmount', () => {
    const { result, unmount } = setup('failed');
    act(() => result.current.retry());
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
