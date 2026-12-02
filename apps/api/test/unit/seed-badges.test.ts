import { describe, expect, it } from 'vitest';
import { SEED_BADGES } from '../../src/db/seed-catalog-data.js';
import { BADGE_ICON_KEY_PATTERN } from '../../src/modules/progress/internal/schema.js';

// Mirrored in apps/mobile/test/shared/ui/badge-icons-catalog.test.tsx: the app registers exactly
// these keys in BADGE_ICONS, so no seed badge falls back to the generic icon (GAM-04).
const SEED_ICON_KEYS = [
  'first-fire',
  'mini-chef',
  'personal-touch',
  'arrival-arabia',
  'beyond-basics',
  'routine-chef',
  'kitchen-alchemist',
  'great-civilizations',
  'evolution-master',
  'stamped-passport',
  'world-king',
];

describe('SEED_BADGES iconKey invariants (GAM-03 / GAM-04)', () => {
  it('only uses iconKey values matching the OpenAPI pattern when defined', () => {
    for (const badge of SEED_BADGES) {
      if (badge.iconKey !== undefined) {
        expect(badge.iconKey).toMatch(BADGE_ICON_KEY_PATTERN);
      }
    }
  });

  it('gives each of the 11 seed badges its own icon key, in catalog order', () => {
    expect(SEED_BADGES.map((badge) => badge.iconKey)).toEqual(SEED_ICON_KEYS);
  });
});
