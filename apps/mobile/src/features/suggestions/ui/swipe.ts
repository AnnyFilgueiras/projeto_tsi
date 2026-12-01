// Swipe math of the Discover deck (04-descobrir.html), kept pure so it is tested without gestures.

/** Past this horizontal distance (dp) the release decides; below it the card springs back. */
export const SWIPE_DECIDE_DX = 90;

/** The card tilts 1° every 18 dp of drag. */
const TILT_DP_PER_DEGREE = 18;

// A drag only becomes a swipe when it is clearly sideways: at 200% font the card area scrolls
// vertically, and a diagonal thumb must keep scrolling instead of grabbing the card.
const SWIPE_START_DX = 10;
const SWIPE_DOMINANCE = 1.5;

export type SwipeDecision = 'approve' | 'discard';

export function shouldCaptureSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) > SWIPE_START_DX && Math.abs(dx) > Math.abs(dy) * SWIPE_DOMINANCE;
}

/** Right is "Quero cozinhar", left is "Descartar"; null springs the card back. */
export function swipeDecision(dx: number): SwipeDecision | null {
  if (dx > SWIPE_DECIDE_DX) return 'approve';
  if (dx < -SWIPE_DECIDE_DX) return 'discard';
  return null;
}

export function tiltDegrees(dx: number): number {
  return dx / TILT_DP_PER_DEGREE;
}
