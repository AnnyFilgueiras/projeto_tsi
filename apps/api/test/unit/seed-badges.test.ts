import { describe, expect, it } from 'vitest';
import { SEED_BADGES } from '../../src/db/seed-catalog-data.js';
import { BADGE_ICON_KEY_PATTERN } from '../../src/modules/progress/internal/schema.js';

describe('SEED_BADGES iconKey invariants (GAM-03)', () => {
  it('only uses iconKey values matching the OpenAPI pattern when defined', () => {
    for (const badge of SEED_BADGES) {
      if (badge.iconKey !== undefined) {
        expect(badge.iconKey).toMatch(BADGE_ICON_KEY_PATTERN);
      }
    }
  });

  it('keeps the 11 initial badges without iconKey until GAM-04 ships the SVGs', () => {
    expect(SEED_BADGES).toHaveLength(11);
    for (const badge of SEED_BADGES) {
      expect(badge.iconKey).toBeUndefined();
    }
  });
});
