import { useId } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { colors, illustration } from '../theme';

export type StarFill = 'empty' | 'half' | 'full';

export interface StarProps {
  readonly fill: StarFill;
  readonly size?: number;
  /** Tappable stars need a label such as "3 estrelas". */
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
}

const DEFAULT_SIZE = 52;
const STAR_PATH = 'M12 2.2 15 8.6l7 .8-5.2 4.8 1.4 6.9L12 17.6l-6.2 3.5 1.4-6.9L2 9.4l7-.8Z';

const FILL_OFFSET: Readonly<Record<StarFill, string>> = {
  empty: '0%',
  half: '50%',
  full: '100%',
};

/**
 * One rating star (UX-02, 08-receita.html): warm yellow fill with a high-contrast rim so the
 * shape stays legible at 16 dp (Collection), 28 dp (Celebration) and 48 dp (Rating) on creme.
 */
export function Star({ fill, size = DEFAULT_SIZE, onPress, accessibilityLabel }: StarProps) {
  // Strip colons from React's useId so react-native-svg resolves `url(#id)` reliably on Android.
  const gradientId = `star-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const offset = FILL_OFFSET[fill];
  const stroke = fill === 'empty' ? colors.control : illustration.potRim;

  const glyph = (
    <View style={{ width: size, height: size }} testID={`star-${fill}`}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Defs>
          <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset={offset} stopColor={illustration.potBand} />
            <Stop offset={offset} stopColor={colors.surfaceAlt} />
          </LinearGradient>
        </Defs>
        <Path
          d={STAR_PATH}
          fill={`url(#${gradientId})`}
          stroke={stroke}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
  if (!onPress) return glyph;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {glyph}
    </Pressable>
  );
}
