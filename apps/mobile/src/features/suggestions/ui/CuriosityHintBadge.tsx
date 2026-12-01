import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../shared/theme';
import { Icon, useReducedMotionSetting } from '../../../shared/ui';
import type { CuriosityHint } from '../domain/pick-curiosity-hint';
import { DISCOVER_COPY, hintText } from './copy';

const BADGE_SIZE = 30;
const ICON_SIZE = 15;
// Two 1.2 s rings when the card arrives: well under the 5 s ambient ceiling (WCAG 2.2.2).
const PULSE_MS = 1200;
const PULSE_COUNT = 2;
const PULSE_SCALE = 1.5;

export interface CuriosityHintBadgeProps {
  readonly hint: CuriosityHint;
  /** Opens the bubble. Closing belongs to the screen: any touch outside it (WCAG 1.4.13). */
  readonly onOpen: () => void;
}

/**
 * The N04/N05 nudge as a small round button next to the flag, so the dish name leads the card.
 * The message is not on the card: it opens in `CuriosityHintBubble` on tap, and screen readers
 * get it whole from the label.
 */
export function CuriosityHintBadge({ hint, onOpen }: CuriosityHintBadgeProps) {
  const reduced = useReducedMotionSetting();
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Wait for the setting so a reduced-motion user never sees the first frames of the ring.
    if (reduced !== false) return;
    const animation = Animated.loop(
      Animated.timing(ring, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
      { iterations: PULSE_COUNT },
    );
    animation.start(() => ring.setValue(0));
    return () => animation.stop();
  }, [reduced, ring]);

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={hintText(hint)}
      hitSlop={(touchTarget.min - BADGE_SIZE) / 2}
      style={({ pressed }) => [styles.badge, pressed && styles.pressed]}
      testID="curiosity-hint"
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
            transform: [
              { scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, PULSE_SCALE] }) },
            ],
          },
        ]}
      />
      <Icon
        name={hint.kind === 'evolution' ? 'unlock' : 'sparkle'}
        size={ICON_SIZE}
        color={colors.primary}
      />
    </Pressable>
  );
}

/** The opened message; hidden from screen readers, which already read it on the badge. */
export function CuriosityHintBubble({ hint }: { readonly hint: CuriosityHint }) {
  return (
    <View
      style={styles.bubble}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="curiosity-hint-bubble"
    >
      <Text style={styles.bubbleText}>
        {hint.kind === 'evolution' ? (
          DISCOVER_COPY.hintEvolution
        ) : (
          <>
            {DISCOVER_COPY.hintFirstCuisine}
            <Text style={styles.name}>{hint.cuisineName}</Text>
          </>
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.primarySoft,
  },
  pressed: { transform: [{ scale: 0.92 }] },
  ring: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.accent,
  },
  bubble: {
    maxWidth: '100%',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  bubbleText: { ...typography.caption, ...fontWeight.semibold, color: colors.onPrimary },
  name: { ...fontWeight.bold },
});
