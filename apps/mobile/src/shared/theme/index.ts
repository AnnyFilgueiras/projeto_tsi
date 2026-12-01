/**
 * Semantic design tokens (UX-02 palette, docs/fase3/ux-onda1a.md §1.2).
 *
 * Components and screens read every color, spacing, radius, font size and shadow from here; no
 * literal values in `shared/ui` or feature UI. The `allergen*` colors carry food-safety meaning
 * (A06) and must never be reused for anything else.
 *
 * Every text/background and control/background pair the UI draws is listed in
 * `test/shared/theme-contrast.test.ts` and must keep WCAG 1.4.3 (4.5:1 text) or 1.4.11 (3:1
 * controls). Changing a value here without that test passing breaks accessibility (UX-02, #135).
 */
export const colors = {
  // Surfaces (creme)
  background: '#F3E8CC',
  surface: '#FBF5E4',
  // Only for tracks, pressed states and disabled fills: `control` and `danger` fail on it.
  surfaceAlt: '#E6D7B0',
  // Decorative dividers only; never the sole edge of something tappable.
  border: '#E6D7B0',
  // Outline of idle inputs, checkboxes and chips (1.4.11). Fails on surfaceAlt (2.63:1).
  control: '#8C8370',
  // Brand and actions (verde)
  primary: '#19532B',
  onPrimary: '#F3E8CC',
  // Outline of secondary buttons; text inside them stays `primary`.
  primaryOutline: '#5A805B',
  primarySoft: '#E4E5B5',
  // Lime highlight (counters, current dot). Lime on creme is ~1.9:1, so it always sits inside a
  // `primary` outline and carries `onAccent` content.
  accent: '#9ABC04',
  onAccent: '#0E3519',
  // Text
  textPrimary: '#1F2A1F',
  textSecondary: '#4F5745',
  // Same value as textSecondary: the old muted grey failed AA on surfaceAlt, so there is no
  // longer a weaker text tone. The key stays so screens need no rename.
  textMuted: '#4F5745',
  // Food safety (A06) — values unchanged by UX-02.
  allergenSafe: '#166534',
  allergenSafeSoft: '#DCFCE7',
  allergenWarning: '#92400E',
  allergenWarningSoft: '#FEF3C7',
  allergenDanger: '#B91C1C',
  allergenDangerSoft: '#FEE2E2',
  onAllergenDanger: '#FFFFFF',
  // Network / sync state (ADR-008)
  offlineBanner: '#1F2A1F',
  onOfflineBanner: '#F3E8CC',
  // Rewards (ADR-016)
  successUnlock: '#B23E0A',
  successUnlockSoft: '#FDDCC4',
  progress: '#19532B',
  // Generic technical errors (not food-safety). 4.47:1 on surfaceAlt: never place it there.
  danger: '#B8231A',
} as const;

/**
 * Fixed artwork palette of the orange pot illustration (UX-02, PANELA.md), copied from the
 * prototypes. Decorative only: never used for text, controls or food-safety meaning.
 */
export const illustration = {
  potBody: '#FB6015',
  potBand: '#FFCA26',
  potRim: '#B23E0A',
  shine: '#F3E8CC',
  burnt: '#3A1A08',
  smoke: '#4A3B2E',
  stove: '#19532B',
  steam: '#19532B',
  mitt: '#9ABC04',
  mittCuff: '#FFCA26',
  arm: '#19532B',
  flameOuter: '#FB6015',
  flameInner: '#FFCA26',
} as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;

// §1.6 type floor: nothing below 12 sp, body text 16 sp, secondary text 14 sp (theme-contrast test).
export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  subtitle: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  // Current recipe step, readable from the kitchen counter (A04).
  stepBody: { fontSize: 22, lineHeight: 32, fontWeight: '500' },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  overline: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  button: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
} as const;

// Android reads `elevation`; iOS reads the shadow* keys.
export const elevation = {
  none: { elevation: 0 },
  card: {
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  sheet: {
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
  },
} as const;

// dp — §1.6: every tappable element is at least `min`; recipe step navigation uses `comfortable`.
export const touchTarget = { min: 48, comfortable: 56 } as const;
