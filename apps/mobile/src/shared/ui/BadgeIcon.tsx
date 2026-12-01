import { Image, type ImageSourcePropType, StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, spacing } from '../theme';
import { resolveBadgeIcon } from './icons/badge-icons';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/registry';

export interface BadgeIconProps {
  readonly state: 'earned' | 'locked';
  /** e.g. "Primeiro prato, conquistado". */
  readonly accessibilityLabel: string;
  /** Optional catalog `iconKey` (GAM-03); unknown or omitted keys fall back to the generic badge. */
  readonly iconKey?: string;
  readonly icon?: IconName;
  readonly image?: ImageSourcePropType;
}

const BADGE_SIZE = 52;
const ART_SIZE = 28;

/** Badge medal (ADR-016). Locked = not earned yet, marked with a lock, never "lost" (RN04). */
export function BadgeIcon({ state, accessibilityLabel, iconKey, icon, image }: BadgeIconProps) {
  const earned = state === 'earned';
  const tint = earned ? colors.successUnlock : colors.textSecondary;
  const resolved = !image && !icon ? resolveBadgeIcon(iconKey) : null;
  const ResolvedGlyph = resolved?.Glyph;

  return (
    <View
      style={[styles.badge, earned ? styles.earned : styles.locked]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={`badge-${state}`}
    >
      {image ? (
        <Image source={image} style={[styles.art, !earned && styles.lockedArt]} />
      ) : icon ? (
        <Icon name={icon} size={ART_SIZE} color={tint} testID={`badge-icon-${icon}`} />
      ) : ResolvedGlyph && resolved ? (
        // Apply opacity on locked state so multicolor badge SVGs (GAM-04) also stay distinct.
        <View style={!earned ? styles.lockedArt : undefined}>
          <ResolvedGlyph
            width={ART_SIZE}
            height={ART_SIZE}
            color={tint}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            testID={`badge-icon-${resolved.key}`}
          />
        </View>
      ) : null}
      {earned ? null : (
        <View style={styles.lock} testID="badge-lock">
          <Icon name="lock" size={14} color={colors.textSecondary} />
        </View>
      )}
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
  },
  earned: { backgroundColor: colors.successUnlockSoft, borderColor: colors.successUnlock },
  locked: { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
  art: { width: ART_SIZE, height: ART_SIZE },
  lockedArt: { opacity: 0.5 },
  lock: {
    position: 'absolute',
    right: -spacing.xxs,
    bottom: -spacing.xxs,
    padding: spacing.xxs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
});
