import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, radius } from '../../../../shared/theme';
import { useReducedMotion } from '../../../../shared/ui';

const HEIGHT = 4;
const CYCLE_MS = 1200;
const SEGMENT = 0.4;

/**
 * Thin lime bar under "Baixando…" (UX-02C). `startCooking` reports no progress, so it is
 * indeterminate: a segment sweeps across while the download lasts, the one kind of loop §1.6
 * allows to repeat. Static and full under "reduce motion". The busy button already tells screen
 * readers, so the bar is hidden from them.
 */
export function DownloadBar() {
  const reduced = useReducedMotion();
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: CYCLE_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, sweep]);

  const left = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: [`${-SEGMENT * 100}%`, '100%'],
  });

  return (
    <View
      style={styles.track}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="download-bar"
    >
      <Animated.View style={[styles.fill, reduced ? styles.full : { left }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: HEIGHT,
    overflow: 'hidden',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: `${SEGMENT * 100}%`,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  full: { left: 0, width: '100%' },
});
