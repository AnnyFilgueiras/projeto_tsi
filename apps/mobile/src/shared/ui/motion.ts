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

/** Mirrors the system "reduce motion" setting so animated components can stay static. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => active && setReduced(value))
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}
