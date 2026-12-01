import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { illustration, radius } from '../../../../shared/theme';
import { BADGE_ICONS, useReducedMotionSetting } from '../../../../shared/ui';

export interface MedalArtProps {
  readonly iconKey?: string;
  readonly size: number;
  /** Order in the grid: the shine passes medal after medal instead of all at once. */
  readonly shineIndex?: number;
}

const SHINE_MS = 900;
const MEDAL_RIM = 4;
const SHINE_STAGGER_MS = 400;
// The whole sequence ends well before the 5 s ambient ceiling (WCAG 2.2.2), however many medals.
const SHINE_MAX_DELAY_MS = 3000;

/**
 * Yellow medal (UX-02F). A badge without its own art (today all of them: `BADGE_ICONS` is still
 * empty) shows the Panelada pot; registered art takes its place with no screen change. Decorative:
 * the button around it carries the name and the date.
 */
export function MedalArt({ iconKey, size, shineIndex }: MedalArtProps) {
  const Glyph = iconKey && Object.hasOwn(BADGE_ICONS, iconKey) ? BADGE_ICONS[iconKey] : undefined;
  const art = size * 0.58;
  return (
    <View
      style={[styles.disc, { width: size, height: size }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Glyph ? (
        <Glyph width={art} height={art} testID={`badge-icon-${iconKey}`} />
      ) : (
        <PotPlaceholder size={art} />
      )}
      {shineIndex !== undefined ? <Shine index={shineIndex} /> : null}
    </View>
  );
}

function PotPlaceholder({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 28 28" testID="medal-placeholder">
      <Rect x="2.5" y="13" width="4" height="2.4" rx="1.2" fill={illustration.potRim} />
      <Rect x="21.5" y="13" width="4" height="2.4" rx="1.2" fill={illustration.potRim} />
      <Path d="M6 12h16v8a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4z" fill={illustration.potBody} />
      <Rect x="6" y="15.3" width="16" height="2" fill={illustration.potBand} />
      <Rect x="4.5" y="11" width="19" height="2.2" rx="1.1" fill={illustration.potRim} />
      <Path d="M8 11a6 4 0 0 1 12 0z" fill={illustration.potBody} />
      <Rect x="12.4" y="3.6" width="3.2" height="2.6" rx="1.3" fill={illustration.potRim} />
      <Rect x="13.3" y="5.6" width="1.4" height="2.4" fill={illustration.potRim} />
    </Svg>
  );
}

/** One light sweep when the section opens; never with reduced motion. */
function Shine({ index }: { index: number }) {
  const reduced = useReducedMotionSetting();
  const [width, setWidth] = useState(0);
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced !== false || width === 0) return;
    const animation = Animated.timing(sweep, {
      toValue: 1,
      duration: SHINE_MS,
      delay: Math.min(index * SHINE_STAGGER_MS, SHINE_MAX_DELAY_MS),
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, width, index, sweep]);

  if (reduced !== false) return null;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        testID="medal-shine"
        style={[
          styles.shine,
          {
            transform: [
              {
                translateX: sweep.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-width, width * 1.5],
                }),
              },
              { rotate: '20deg' },
            ],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: radius.pill,
    borderWidth: MEDAL_RIM,
    borderColor: illustration.medalRim,
    backgroundColor: illustration.medal,
  },
  shine: {
    position: 'absolute',
    top: '-20%',
    bottom: '-20%',
    width: '30%',
    backgroundColor: illustration.shine,
    opacity: 0.6,
  },
});
