import { renderHook } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import { fontFamily, fontWeight, typography } from '../../src/shared/theme';
import { useAppFonts } from '../../src/shared/ui/useAppFonts';

jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
const mockedUseFonts = jest.mocked(useFonts);

describe('useAppFonts (UX-02T2)', () => {
  beforeEach(() => mockedUseFonts.mockReset());

  it('registers the three Nunito weights under the theme family names', () => {
    mockedUseFonts.mockReturnValue([false, null]);
    renderHook(() => useAppFonts());
    expect(Object.keys(mockedUseFonts.mock.calls[0]![0] as object).sort()).toEqual(
      Object.values(fontFamily).sort(),
    );
  });

  it('holds the app while the fonts load', () => {
    mockedUseFonts.mockReturnValue([false, null]);
    expect(renderHook(() => useAppFonts()).result.current).toBe(false);
  });

  it('opens the app once the fonts load', () => {
    mockedUseFonts.mockReturnValue([true, null]);
    expect(renderHook(() => useAppFonts()).result.current).toBe(true);
  });

  it('opens the app with the system font when loading fails', () => {
    mockedUseFonts.mockReturnValue([false, new Error('font asset missing')]);
    expect(renderHook(() => useAppFonts()).result.current).toBe(true);
  });
});

describe('typography tokens', () => {
  const weights = Object.values(fontWeight);

  // A numeric fontWeight beside a Nunito family renders the system font on Android (>= 700).
  it.each(Object.entries(typography))(
    '%s sets its weight only through a Nunito family',
    (_n, style) => {
      expect(style).not.toHaveProperty('fontWeight');
      expect(weights).toContainEqual({ fontFamily: style.fontFamily });
    },
  );
});
