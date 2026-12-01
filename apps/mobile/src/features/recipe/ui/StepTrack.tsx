import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import {
  MOTION_FEEDBACK_MS,
  Pot,
  colors,
  radius,
  spacing,
  useReducedMotion,
} from '../../../shared';
import { RECIPE_COPY } from './copy';

export interface StepTrackProps {
  /** 0-based current step. */
  readonly current: number;
  readonly total: number;
}

const TRACK_HEIGHT = 10;
const DOT_SIZE = 12;
const RIDER_WIDTH = 28;
const RIDER_HEIGHT = 25;
const ROCK_DEG = 6;

/**
 * Step progress (08-receita.html): a bar with the little pot riding on its tip. Everything moves
 * with `translateX` on the native driver, so the ride stays smooth while the list scrolls to the
 * new step at the same time (#140 risk 6). Reduced motion jumps straight to the new place.
 */
export function StepTrack({ current, total }: StepTrackProps) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const ratio = total > 0 ? (current + 1) / total : 0;
  const progress = useRef(new Animated.Value(ratio)).current;
  const rock = useRef(new Animated.Value(0)).current;
  const first = useRef(true);

  useEffect(() => {
    // The first value is where the cook left off: placed, not animated.
    if (first.current || reduced) {
      first.current = false;
      progress.setValue(ratio);
      return;
    }
    const ride = Animated.parallel([
      Animated.timing(progress, {
        toValue: ratio,
        duration: MOTION_FEEDBACK_MS,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      // The pot rocks while it rides, then settles upright.
      Animated.sequence([
        Animated.timing(rock, {
          toValue: 1,
          duration: MOTION_FEEDBACK_MS / 4,
          useNativeDriver: true,
        }),
        Animated.timing(rock, {
          toValue: -1,
          duration: MOTION_FEEDBACK_MS / 2,
          useNativeDriver: true,
        }),
        Animated.timing(rock, {
          toValue: 0,
          duration: MOTION_FEEDBACK_MS / 4,
          useNativeDriver: true,
        }),
      ]),
    ]);
    ride.start();
    return () => ride.stop();
  }, [ratio, reduced, progress, rock]);

  const tip = progress.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
  const fillShift = progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  const rotate = rock.interpolate({
    inputRange: [-1, 1],
    outputRange: [`-${ROCK_DEG}deg`, `${ROCK_DEG}deg`],
  });
  const label = RECIPE_COPY.stepCounter(current + 1, total);

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 1, max: total, now: current + 1 }}
      testID="step-track"
    >
      <View style={styles.track} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        <Animated.View style={[styles.fill, { transform: [{ translateX: fillShift }] }]} />
      </View>
      <Animated.View
        pointerEvents="none"
        style={[styles.dot, { transform: [{ translateX: tip }] }]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.rider, { transform: [{ translateX: tip }, { rotate }] }]}
      >
        <Pot state="cooking" size="rider" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: RIDER_HEIGHT + spacing.xxs, justifyContent: 'center' },
  track: {
    height: TRACK_HEIGHT,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  fill: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.primary },
  dot: {
    position: 'absolute',
    left: -DOT_SIZE / 2,
    bottom: (TRACK_HEIGHT - DOT_SIZE) / 2,
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  rider: {
    position: 'absolute',
    top: 0,
    left: -RIDER_WIDTH / 2,
    width: RIDER_WIDTH,
    height: RIDER_HEIGHT,
  },
});
