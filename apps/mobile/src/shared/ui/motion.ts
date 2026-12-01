import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

// Three time bands from §1.6 (UX-02, #135). Every animation also honors `useReducedMotion`, which
// replaces it with a still pose.

/** Interface transition ceiling: sheets, tab changes, buttons, progress bars. */
export const MOTION_DURATION_MS = 300;

/** Feedback ceiling: motion that answers a tap (a card flying to the Cozinha tab, a step bar). */
export const MOTION_FEEDBACK_MS = 500;

/**
 * Ambient ceiling: decorative loops (pot steam, medal shine) must stop on their own by then so
 * nothing moves forever without a pause control (WCAG 2.2.2). Only loading indicators may loop.
 */
export const MOTION_AMBIENT_MAX_MS = 5000;

/**
 * The system "reduce motion" setting, or `null` while it is still being read. Components that
 * start a loop on mount wait for a value so they never play a few frames before stopping.
 */
export function useReducedMotionSetting(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => active && setReduced(value))
      .catch(() => active && setReduced(false));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}

/** Mirrors the system "reduce motion" setting so animated components can stay static. */
export function useReducedMotion(): boolean {
  return useReducedMotionSetting() === true;
}
