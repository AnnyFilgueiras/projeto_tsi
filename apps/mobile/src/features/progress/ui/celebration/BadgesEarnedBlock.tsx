import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { BadgeIcon, MOTION_AMBIENT_MAX_MS, useReducedMotionSetting } from '../../../../shared/ui';
import type { CelebrationView } from '../../domain/celebration';
import { CELEBRATION_COPY } from './copy';

export interface BadgesEarnedBlockProps {
  readonly badges: CelebrationView['badges'];
}

const SHINE_DELAY_MS = 1200;
const SHINE_DURATION_MS = Math.min(2000, MOTION_AMBIENT_MAX_MS - SHINE_DELAY_MS);

/**
 * Block D (RN04, UX-02E): surface card with one-shot medal shine (never loops, off with reduced
 * motion), badge name, description and permanence line.
 */
export function BadgesEarnedBlock({ badges }: BadgesEarnedBlockProps) {
  const reduced = useReducedMotionSetting();
  const animate = reduced === false;
  const shine = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animate) return;
    shine.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(SHINE_DELAY_MS),
      Animated.timing(shine, {
        toValue: 1,
        duration: SHINE_DURATION_MS,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [animate, shine]);

  return (
    <View style={styles.card}>
      <Text style={styles.overline}>{CELEBRATION_COPY.badgeOverline(badges.length)}</Text>
      {badges.map((badge) => (
        <View key={badge.badgeId} style={styles.row}>
          <View style={styles.medalWrap}>
            <BadgeIcon
              state="earned"
              iconKey={badge.iconKey}
              accessibilityLabel={CELEBRATION_COPY.badgeA11y(badge.name)}
            />
            {animate ? (
              <Animated.View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.shineBar,
                  {
                    opacity: shine.interpolate({
                      inputRange: [0, 0.2, 0.8, 1],
                      outputRange: [0, 0.55, 0.55, 0],
                    }),
                    transform: [
                      {
                        translateX: shine.interpolate({
                          inputRange: [0, 1],
                          outputRange: [-40, 70],
                        }),
                      },
                      { rotate: '20deg' },
                    ],
                  },
                ]}
              />
            ) : null}
          </View>
          <View style={styles.text}>
            <Text style={styles.name}>{badge.name}</Text>
            <Text style={styles.reason}>{badge.description}</Text>
            <Text style={styles.forever}>{CELEBRATION_COPY.badgeForever}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.sm + spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  medalWrap: { overflow: 'hidden', borderRadius: radius.pill },
  shineBar: {
    position: 'absolute',
    top: -spacing.sm,
    bottom: -spacing.sm,
    left: 0,
    width: spacing.md,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, gap: spacing.xxs },
  name: { ...typography.body, ...fontWeight.bold, color: colors.textPrimary },
  reason: { ...typography.caption, color: colors.textSecondary },
  forever: { ...typography.caption, color: colors.textSecondary },
});
