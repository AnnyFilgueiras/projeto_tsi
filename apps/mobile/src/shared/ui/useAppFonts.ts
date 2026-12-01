import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { useFonts } from 'expo-font';
import { fontFamily } from '../theme';

// Per-weight imports: the package index would bundle all 16 Nunito files, the theme uses 3.
const NUNITO = {
  [fontFamily.regular]: Nunito_400Regular,
  [fontFamily.semibold]: Nunito_600SemiBold,
  [fontFamily.bold]: Nunito_700Bold,
};

/**
 * Registers Nunito under the theme's family names (UX-02T2) and tells whether the app may render.
 * A failed load also returns `true`: those names then fall back to the system font, so a font
 * never blocks the app.
 */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(NUNITO);
  return loaded || error !== null;
}
