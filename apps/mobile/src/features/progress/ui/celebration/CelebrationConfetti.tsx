import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, illustration, radius } from '../../../../shared/theme';
import { MOTION_AMBIENT_MAX_MS, useReducedMotionSetting } from '../../../../shared/ui';

const TOTAL_DURATION_MS = Math.min(2400, MOTION_AMBIENT_MAX_MS);
const PALETTE = [
  illustration.potBand,
  illustration.potBody,
  colors.accent,
  colors.primary,
  colors.danger,
] as const;

interface Piece {
  readonly leftPercent: `${number}%`;
  readonly topOffset: number;
  readonly color: string;
  readonly rotate: `${number}deg`;
}

// 24 pieces grouped into 3 animated layers (8 static views per layer) so the burst stays rich
// visually while only animating 3 native/JS nodes instead of 24.
const LAYERS: readonly (readonly Piece[])[] = [0, 1, 2].map((layer) =>
  Array.from({ length: 8 }, (_, j) => {
    const i = layer * 8 + j;
    return {
      leftPercent: `${(i * 37) % 94}%` as `${number}%`,
      topOffset: (j % 4) * 14,
      color: PALETTE[i % PALETTE.length]!,
      rotate: `${(i * 23) % 360}deg` as `${number}deg`,
    };
  }),
);

/**
 * One-shot decorative confetti burst over the celebrating pot (UX-02E, 08-receita.html).
 * Hidden from screen readers, never blocks touches, never loops and stays off with
 * "reduce motion" (WCAG 2.2.2, 2.3.1).
 */
export function CelebrationConfetti() {
  const reduced = useReducedMotionSetting();
  const clock = useRef(new Animated.Value(0)).current;
  const active = reduced === false;

  useEffect(() => {
    if (!active) return;
    clock.setValue(0);
    const anim = Animated.timing(clock, {
      toValue: 1,
      duration: TOTAL_DURATION_MS,
      easing: Easing.bezier(0.2, 0.6, 0.4, 1),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [active, clock]);

  const layerStyles = useMemo(
    () =>
      LAYERS.map((_, layer) => {
        const start = layer * 0.1;
        const end = Math.min(1, start + 0.8);
        return {
          opacity: clock.interpolate({
            inputRange: [0, start, start + 0.06, end - 0.1, end, 1],
            outputRange: [0, 0, 1, 0.9, 0, 0],
            extrapolate: 'clamp',
          }),
          transform: [
            {
              translateY: clock.interpolate({
                inputRange: [start, end],
                outputRange: [-16, 150],
                extrapolate: 'clamp',
              }),
            },
          ],
        };
      }),
    [clock],
  );

  if (!active) return null;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.layer}
      testID="celebration-confetti"
    >
      {LAYERS.map((pieces, layer) => (
        <Animated.View key={layer} style={[StyleSheet.absoluteFill, layerStyles[layer]]}>
          {pieces.map((piece, i) => (
            <View
              key={i}
              style={[
                styles.piece,
                {
                  left: piece.leftPercent,
                  top: piece.topOffset,
                  backgroundColor: piece.color,
                  transform: [{ rotate: piece.rotate }],
                },
              ]}
            />
          ))}
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  piece: {
    position: 'absolute',
    width: 8,
    height: 12,
    borderRadius: radius.sm,
  },
});
