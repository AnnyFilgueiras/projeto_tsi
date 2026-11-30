import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

// ux-onda1a.md §1.6 has three motion bands (decided in UX-02, #69; PANELA.md §8).

/** Interface transitions: sheets, tabs, buttons, progress bars. */
export const MOTION_DURATION_MS = 300;

/** Response to a tap: card and flag flights, recipe step bar advance. */
export const MOTION_FEEDBACK_MS = 500;

/**
 * Ceiling for ambient loops (pot breathing, steam, burnt-pot smoke, badge shine). Anything that
 * moves on its own must stop within ~5 s (WCAG 2.2.2); only loading may loop while it lasts.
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
