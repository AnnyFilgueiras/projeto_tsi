import { colors, typography } from '../../src/shared/theme';

type Token = keyof typeof colors;

// WCAG 2.x relative luminance of an sRGB hex color.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT = 4.5; // WCAG 1.4.3
const NON_TEXT = 3; // WCAG 1.4.11 (control outlines, icons, progress fill)

/**
 * Every foreground/background pair the UI draws (UX-02, docs/fase3/ux-onda1a.md §1.2). A new pair
 * in a component belongs here first; a pair missing from this list is not allowed in the app.
 */
const PAIRS: ReadonlyArray<readonly [fg: Token, bg: Token, min: number]> = [
  // Body and secondary text on every surface
  ...(['background', 'surface', 'surfaceAlt'] as const).flatMap((bg) => [
    ['textPrimary', bg, TEXT] as const,
    ['textSecondary', bg, TEXT] as const,
    ['textMuted', bg, TEXT] as const,
    ['primary', bg, TEXT] as const,
  ]),
  // Actions
  ['onPrimary', 'primary', TEXT],
  ['primary', 'primarySoft', TEXT],
  ['textPrimary', 'primarySoft', TEXT],
  ['primarySoft', 'textPrimary', TEXT], // TextLink `onDark` on Toast
  ['onPrimary', 'textPrimary', TEXT], // Toast message
  ['onAccent', 'accent', TEXT],
  ['primary', 'accent', NON_TEXT], // outline that makes lime visible on creme
  // Control outlines (only on surface/background — fails on surfaceAlt)
  ['control', 'surface', NON_TEXT],
  ['control', 'background', NON_TEXT],
  ['primaryOutline', 'surface', NON_TEXT],
  ['primaryOutline', 'background', NON_TEXT],
  ['progress', 'surfaceAlt', NON_TEXT],
  // Errors (never on surfaceAlt: 4.47:1)
  ['danger', 'surface', TEXT],
  ['danger', 'background', TEXT],
  // Offline / sync
  ['onOfflineBanner', 'offlineBanner', TEXT],
  // Rewards
  ['successUnlock', 'successUnlockSoft', TEXT],
  ['successUnlock', 'surface', TEXT],
  ['successUnlock', 'background', TEXT],
  ['onPrimary', 'successUnlock', TEXT],
  ['textSecondary', 'successUnlockSoft', TEXT],
  // Food safety (A06): badges on their soft fill and on the app surfaces
  ['allergenSafe', 'allergenSafeSoft', TEXT],
  ['allergenWarning', 'allergenWarningSoft', TEXT],
  ['allergenDanger', 'allergenDangerSoft', TEXT],
  ['onAllergenDanger', 'allergenDanger', TEXT],
  ...(['allergenSafe', 'allergenWarning', 'allergenDanger'] as const).flatMap((fg) => [
    [fg, 'surface', TEXT] as const,
    [fg, 'background', TEXT] as const,
  ]),
];

describe('theme contrast (WCAG AA)', () => {
  it.each(PAIRS)('%s on %s reaches %d:1', (fg, bg, min) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });

  // Pins the trap: these tokens look usable on surfaceAlt but are not (UX-02 corrections 1 and 4).
  it.each([
    ['control', NON_TEXT],
    ['danger', TEXT],
  ] as const)('%s stays forbidden on surfaceAlt', (fg, min) => {
    expect(contrast(colors[fg], colors.surfaceAlt)).toBeLessThan(min);
  });
});

describe('type floor (§1.6)', () => {
  it.each(Object.entries(typography))('%s is at least 12 sp', (_name, style) => {
    expect(style.fontSize).toBeGreaterThanOrEqual(12);
  });

  it('keeps body at 16 sp and secondary text at 14 sp', () => {
    expect(typography.body.fontSize).toBeGreaterThanOrEqual(16);
    expect(typography.caption.fontSize).toBeGreaterThanOrEqual(14);
  });

  it('gives every style a line height of at least its font size', () => {
    for (const style of Object.values(typography)) {
      expect(style.lineHeight).toBeGreaterThanOrEqual(style.fontSize);
    }
  });
});
