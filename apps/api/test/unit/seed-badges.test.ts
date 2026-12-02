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
});
