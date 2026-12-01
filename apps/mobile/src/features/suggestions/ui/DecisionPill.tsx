import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import {
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../shared/theme';
import { Icon, MOTION_DURATION_MS, useReducedMotion } from '../../../shared/ui';

const DROP_DP = 10;
// Drawn small to keep the pill compact; the hit area still reaches 48 dp (§1.6).
const ACTION_HEIGHT = 32;
const ACTION_SLOP = (touchTarget.min - ACTION_HEIGHT) / 2;

export interface DecisionPillProps {
  readonly message: string;
  /** Dark "tinta" fill for a failure, so it never reads as the green success. */
  readonly alert?: boolean;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

/**
 * Compact notice at the top of the card ("Foi para Candidatas · Ver", "Descartada · Desfazer"):
 * far from the footer buttons and from the hint bubble. Not the shared `Toast`: that one is a
 * live region, and the screen already announces the message once (WCAG 4.1.3), so it would be
 * read twice. Timing and visibility belong to the screen.
 */
export function DecisionPill({ message, alert = false, actionLabel, onAction }: DecisionPillProps) {
  const reduced = useReducedMotion();
  const drop = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      drop.setValue(1);
      return;
    }
    const animation = Animated.timing(drop, {
      toValue: 1,
      duration: MOTION_DURATION_MS,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, drop]);

  return (
    <Animated.View
      style={[
        styles.pill,
        alert && styles.alert,
        {
          opacity: drop,
          transform: [
            { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-DROP_DP, 0] }) },
          ],
        },
      ]}
      testID="decision-pill"
    >
      {alert ? null : <Icon name="check" size={14} color={colors.accent} />}
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        // A filled lime chip: plain text on the green pill did not read as something to tap.
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          hitSlop={{ top: ACTION_SLOP, bottom: ACTION_SLOP, left: spacing.xs, right: spacing.xs }}
          style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
        >
          <Text style={styles.actionLabel}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
    paddingLeft: spacing.sm,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  alert: { backgroundColor: colors.textPrimary, paddingRight: spacing.sm },
  // Wraps to two lines at 200% instead of pushing "Ver"/"Desfazer" out (04-descobrir.html).
  message: { ...typography.caption, ...fontWeight.bold, flexShrink: 1, color: colors.onPrimary },
  action: {
    flexShrink: 0,
    // A touch more air than the pill's 4 dp gap between the message and its button.
    marginLeft: spacing.xxs,
    minHeight: ACTION_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  actionPressed: { opacity: 0.8 },
  actionLabel: { ...typography.caption, ...fontWeight.bold, color: colors.onAccent },
});
