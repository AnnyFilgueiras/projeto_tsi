import { useCallback, useEffect, useRef, useState } from 'react';
import { loadingCycleMs, swapDurationMs } from './pot-motion';
import { type PotSize, type PotState, type PotStatus, potStateFor } from './pot-states';

export interface PotFlow {
  /** The state to hand to `<Pot state={…} />`, already respecting the hand-offs below. */
  readonly state: PotState;
  /** "Tentar novamente": plays `swap`, then `loading`. No-op unless the pot is burnt. */
  readonly retry: () => void;
}

export interface PotFlowOptions {
  /** Sets the loading cycle (3.4 s hero / 1.4 s small) and swap length (2.0 s / 1.2 s). */
  readonly size?: PotSize;
}

/**
 * Hand-offs between pot states that must not be instant (PANELA.md §5), kept in one place:
 * - leaving `loading` waits for the end of the current cycle, so the mitt never drops the lid
 *   mid-gesture;
 * - `retry()` from `burnt` plays `swap` and then `loading`, whatever the status meanwhile.
 */
export function usePotFlow(status: PotStatus, { size = 'hero' }: PotFlowOptions = {}): PotFlow {
  const target = potStateFor(status);
  const [state, setState] = useState<PotState>(target);
  // The loading cycle is anchored on when loading started, not on when the status changed.
  const loadingSince = useRef(Date.now());
  const cycleMs = loadingCycleMs(size);
  const swapMs = swapDurationMs(size);

  const enter = useCallback((next: PotState) => {
    if (next === 'loading') loadingSince.current = Date.now();
    setState(next);
  }, []);

  useEffect(() => {
    if (state === 'swap') {
      const timer = setTimeout(() => enter('loading'), swapMs);
      return () => clearTimeout(timer);
    }
    if (state === target) return;
    if (state === 'loading') {
      const elapsed = Date.now() - loadingSince.current;
      const timer = setTimeout(() => enter(target), cycleMs - (elapsed % cycleMs));
      return () => clearTimeout(timer);
    }
    enter(target);
  }, [state, target, cycleMs, swapMs, enter]);

  const retry = useCallback(() => {
    setState((current) => (current === 'burnt' ? 'swap' : current));
  }, []);

  return { state, retry };
}
