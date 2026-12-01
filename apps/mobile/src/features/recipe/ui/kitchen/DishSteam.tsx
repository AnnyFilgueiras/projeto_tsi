import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { illustration as ink } from '../../../../shared/theme';
import { useReducedMotionSetting } from '../../../../shared/ui';

const AnimatedG = Animated.createAnimatedComponent(G);

/** Same box as `DishThumb variant="thumb"`; the wisps are drawn in its units (05-cozinha.html). */
const THUMB_SIZE = 72;
// Three wisps in the thumbnail's own units.
const WISPS = ['M26 30c-4-4 4-7 0-11', 'M36 28c-4-4 4-7 0-11', 'M46 30c-4-4 4-7 0-11'];
/** The wisp that stays once the puffs are over: the dish is still on the stove. */
const STILL_WISP = 1;
const STILL_OPACITY = 0.5;
const PEAK_OPACITY = 0.7;
// Each wisp rises for 2.4 s, staggered by 0.8 s: 4 s in all, inside the 5 s ambient ceiling
// (WCAG 2.2.2), then everything holds still.
const PUFF_MS = 2400;
const STAGGER_MS = 800;
const TOTAL_MS = PUFF_MS + STAGGER_MS * (WISPS.length - 1);
const RISE_FROM = 6;
const RISE_TO = -14;

/**
 * Steam over a dish that is cooking (UX-02C): one pass of three wisps, then a single still wisp.
 * Under "reduce motion" only the still wisp. Decorative, hidden from screen readers.
 */
export function DishSteam() {
  const reduced = useReducedMotionSetting();
  const clock = useRef(new Animated.Value(0)).current;
  const animate = reduced === false;

  useEffect(() => {
    if (!animate) return;
    clock.setValue(0);
    const animation = Animated.timing(clock, {
      toValue: 1,
      duration: TOTAL_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [animate, clock]);

  return (
    <Svg
      style={styles.overlay}
      width={THUMB_SIZE}
      height={THUMB_SIZE}
      viewBox={`0 0 ${THUMB_SIZE} ${THUMB_SIZE}`}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="dish-steam"
    >
      <G fill="none" stroke={ink.steam} strokeWidth={2.5} strokeLinecap="round" opacity={0.55}>
        {WISPS.map((d, i) => {
          const stays = i === STILL_WISP;
          if (!animate) {
            return <Path key={d} d={d} opacity={stays ? STILL_OPACITY : 0} />;
          }
          const start = (i * STAGGER_MS) / TOTAL_MS;
          const end = (i * STAGGER_MS + PUFF_MS) / TOTAL_MS;
          const peak = start + (end - start) * 0.3;
          const opacity = clock.interpolate({
            inputRange: [0, start, peak, end, 1],
            outputRange: [0, 0, PEAK_OPACITY, 0, stays ? STILL_OPACITY : 0],
          });
          const translateY = clock.interpolate({
            inputRange: [0, start, end, 1],
            outputRange: [RISE_FROM, RISE_FROM, RISE_TO, stays ? 0 : RISE_TO],
          });
          return (
            <AnimatedG key={d} opacity={opacity} translateY={translateY}>
              <Path d={d} />
            </AnimatedG>
          );
        })}
      </G>
    </Svg>
  );
}

// Fixed size on top of the thumbnail: no stretching, whatever the card's height or font scale.
const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0 },
});
