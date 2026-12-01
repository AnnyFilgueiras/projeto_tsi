import {
  shouldCaptureSwipe,
  swipeDecision,
  tiltDegrees,
} from '../../src/features/suggestions/ui/swipe';

describe('Discover swipe math', () => {
  it('decides only past 90 dp, right approves and left discards', () => {
    expect(swipeDecision(91)).toBe('approve');
    expect(swipeDecision(-91)).toBe('discard');
    expect(swipeDecision(90)).toBeNull();
    expect(swipeDecision(-40)).toBeNull();
  });

  it('captures a clearly sideways drag and leaves vertical or diagonal ones to the scroll', () => {
    expect(shouldCaptureSwipe(30, 5)).toBe(true);
    expect(shouldCaptureSwipe(-30, 5)).toBe(true);
    expect(shouldCaptureSwipe(8, 0)).toBe(false);
    expect(shouldCaptureSwipe(20, 18)).toBe(false);
    expect(shouldCaptureSwipe(2, 40)).toBe(false);
  });

  it('tilts 1° every 18 dp', () => {
    expect(tiltDegrees(36)).toBe(2);
    expect(tiltDegrees(-90)).toBe(-5);
  });
});
