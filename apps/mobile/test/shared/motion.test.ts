import { MOTION_AMBIENT_MAX_MS, MOTION_DURATION_MS, MOTION_FEEDBACK_MS } from '../../src/shared/ui';

describe('motion bands (§1.6)', () => {
  it('caps transitions at 300 ms, feedback at 500 ms and ambient loops at 5 s', () => {
    expect(MOTION_DURATION_MS).toBe(300);
    expect(MOTION_FEEDBACK_MS).toBe(500);
    // WCAG 2.2.2: anything moving longer than 5 s needs a pause control, which the app has none of.
    expect(MOTION_AMBIENT_MAX_MS).toBeLessThanOrEqual(5000);
  });

  it('keeps transition < feedback < ambient', () => {
    expect(MOTION_DURATION_MS).toBeLessThan(MOTION_FEEDBACK_MS);
    expect(MOTION_FEEDBACK_MS).toBeLessThan(MOTION_AMBIENT_MAX_MS);
  });
});
