import { render, screen } from '@testing-library/react-native';
import type { FC } from 'react';
import { View } from 'react-native';
import type { SvgProps } from 'react-native-svg';
import { BADGE_ICONS, BadgeIcon, resolveBadgeIcon } from '../../../src/shared/ui';

const CustomBadgeSvg: FC<SvgProps> = (props) => <View {...props} />;

describe('resolveBadgeIcon (GAM-03 / RN04)', () => {
  it('returns the registered SVG when iconKey is known', () => {
    const resolved = resolveBadgeIcon('first-dish', { 'first-dish': CustomBadgeSvg });
    expect(resolved.key).toBe('first-dish');
    expect(resolved.Glyph).toBe(CustomBadgeSvg);
  });

  it.each([undefined, '', 'unknown-badge', 'toString', 'constructor'])(
    'silently falls back to the generic badge icon for %p',
    (key) => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        const resolved = resolveBadgeIcon(key, { 'first-dish': CustomBadgeSvg });
        expect(resolved.key).toBe('badge');
        expect(resolved.Glyph).not.toBe(CustomBadgeSvg);
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
        error.mockRestore();
      }
    },
  );
});

describe('BadgeIcon with iconKey (GAM-03 / ADR-016)', () => {
  const mutableRegistry = BADGE_ICONS as Record<string, FC<SvgProps>>;

  beforeEach(() => {
    mutableRegistry['test-emblem'] = CustomBadgeSvg;
  });

  afterEach(() => {
    delete mutableRegistry['test-emblem'];
  });

  it('renders the custom SVG for a known iconKey and keeps earned vs locked distinct', () => {
    const { rerender } = render(
      <BadgeIcon
        state="earned"
        iconKey="test-emblem"
        accessibilityLabel="Primeiro prato, conquistado"
      />,
    );
    expect(screen.getByRole('image', { name: 'Primeiro prato, conquistado' })).toBeTruthy();
    expect(screen.getByTestId('badge-earned')).toBeTruthy();
    expect(
      screen.getByTestId('badge-icon-test-emblem', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId('badge-lock')).toBeNull();

    rerender(
      <BadgeIcon
        state="locked"
        iconKey="test-emblem"
        accessibilityLabel="Primeiro prato, ainda não conquistado"
      />,
    );
    expect(
      screen.getByRole('image', { name: 'Primeiro prato, ainda não conquistado' }),
    ).toBeTruthy();
    expect(screen.getByTestId('badge-locked')).toBeTruthy();
    expect(
      screen.getByTestId('badge-icon-test-emblem', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByTestId('badge-lock')).toBeTruthy();
  });

  it('falls back to the generic badge icon when iconKey is omitted or unknown', () => {
    const { rerender } = render(
      <BadgeIcon state="earned" accessibilityLabel="Sem chave, conquistado" />,
    );
    expect(screen.getByTestId('badge-icon-badge', { includeHiddenElements: true })).toBeTruthy();

    rerender(
      <BadgeIcon
        state="locked"
        iconKey="not-in-app-yet"
        accessibilityLabel="Chave futura, ainda não conquistado"
      />,
    );
    expect(screen.getByTestId('badge-icon-badge', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('badge-lock')).toBeTruthy();
  });
});
