import { render, screen } from '@testing-library/react-native';
import { BADGE_ICONS, BadgeIcon, resolveBadgeIcon } from '../../../src/shared/ui';

// Mirrors SEED_ICON_KEYS in apps/api/test/unit/seed-badges.test.ts (the app cannot import the
// API seed). A key added to the seed without its SVG here would show the generic badge (GAM-04).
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

describe('BADGE_ICONS catalog coverage (GAM-04)', () => {
  it('registers exactly one artwork per seed badge key', () => {
    expect(Object.keys(BADGE_ICONS).sort()).toEqual([...SEED_ICON_KEYS].sort());
  });

  it.each(SEED_ICON_KEYS)('resolves %s to its own artwork, never the generic badge', (key) => {
    expect(resolveBadgeIcon(key).key).toBe(key);
  });

  it.each(SEED_ICON_KEYS)('draws %s in both earned and locked states', (key) => {
    const { rerender } = render(
      <BadgeIcon state="earned" iconKey={key} accessibilityLabel={`${key}, conquistado`} />,
    );
    expect(screen.getByTestId(`badge-icon-${key}`, { includeHiddenElements: true })).toBeTruthy();

    rerender(<BadgeIcon state="locked" iconKey={key} accessibilityLabel={`${key}, bloqueado`} />);
    expect(screen.getByTestId(`badge-icon-${key}`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('badge-lock')).toBeTruthy();
  });
});
