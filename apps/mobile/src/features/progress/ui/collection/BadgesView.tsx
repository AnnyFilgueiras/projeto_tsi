import { type RefObject, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  elevation,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { BadgeIcon, ProgressBar } from '../../../../shared/ui';
import type { BadgeView, EarnedBadge } from '../../domain/progress-model';
import { COLLECTION_COPY } from './copy';
import { MedalArt } from './MedalArt';

export interface BadgesViewProps {
  readonly badges: BadgeView;
  /** Opens the medal sheet; the focus returns to `returnFocusTo` when it closes. */
  readonly onOpenBadge: (badge: EarnedBadge, returnFocusTo: RefObject<View | null>) => void;
}

const MEDAL_SIZE = 56;

/**
 * US16 / RN03–RN04: earned badges as medals that open their details, then the next milestones
 * with a goal-gradient bar, each showing its own art dimmed and locked so the user sees what
 * there is to win (GAM-04). "Conquistados" disappears while empty; the milestones always show
 * (RN04: criteria stay visible), which is also this sub-view's empty state.
 */
export function BadgesView({ badges, onOpenBadge }: BadgesViewProps) {
  return (
    <View style={styles.view}>
      {badges.earned.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.heading}>
            {COLLECTION_COPY.earned}
          </Text>
          <View style={styles.medals}>
            {badges.earned.map((badge, index) => (
              <Medal key={badge.badgeId} badge={badge} index={index} onOpen={onOpenBadge} />
            ))}
          </View>
        </View>
      ) : null}

      {badges.next.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.heading}>
            {COLLECTION_COPY.next}
          </Text>
          {badges.next.map(({ badgeId, name, description, progress, iconKey }) => (
            // One item for the reader: "Chef de Rotina, 4 de 5"; the criterion follows visually.
            <View
              key={badgeId}
              style={styles.goal}
              accessible
              accessibilityLabel={`${COLLECTION_COPY.milestoneA11y(name, progress.current, progress.target)}. ${description}`}
              testID={`next-${badgeId}`}
            >
              {/* Hidden from the reader: the row label already names the badge and its progress. */}
              <View accessible={false} importantForAccessibility="no-hide-descendants">
                <BadgeIcon
                  state="locked"
                  {...(iconKey !== undefined ? { iconKey } : {})}
                  accessibilityLabel={name}
                />
              </View>
              <View style={styles.text}>
                <View style={styles.goalTop}>
                  <Text style={styles.name}>{name}</Text>
                  <Text style={styles.count}>
                    {COLLECTION_COPY.milestone(progress.current, progress.target)}
                  </Text>
                </View>
                <Text style={styles.meta}>{description}</Text>
                <ProgressBar
                  value={progress.target === 0 ? 0 : progress.current / progress.target}
                  accessibilityLabel={name}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Medal({
  badge,
  index,
  onOpen,
}: {
  badge: EarnedBadge;
  index: number;
  onOpen: BadgesViewProps['onOpenBadge'];
}) {
  const ref = useRef<View>(null);
  const date = badge.unlockedAt ? COLLECTION_COPY.date(badge.unlockedAt) : null;
  return (
    <Pressable
      ref={ref}
      onPress={() => onOpen(badge, ref)}
      accessibilityRole="button"
      accessibilityLabel={COLLECTION_COPY.medalA11y(badge.name, date)}
      style={styles.medal}
      testID={`earned-${badge.badgeId}`}
    >
      <MedalArt iconKey={badge.iconKey} size={MEDAL_SIZE} shineIndex={index} />
      <Text style={styles.medalName}>{badge.name}</Text>
      {date ? <Text style={styles.meta}>{date}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  view: { gap: spacing.lg },
  section: { gap: spacing.sm },
  heading: { ...typography.overline, color: colors.textSecondary, letterSpacing: 1.5 },
  medals: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  medal: {
    flexBasis: '45%',
    flexGrow: 1,
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    paddingTop: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  medalName: {
    ...typography.caption,
    ...fontWeight.bold,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  goal: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...elevation.card,
  },
  text: { flex: 1, gap: spacing.xs },
  goalTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing.sm },
  name: { ...typography.body, ...fontWeight.semibold, color: colors.textPrimary, flexGrow: 1 },
  count: { ...typography.caption, ...fontWeight.bold, color: colors.primary },
  meta: { ...typography.caption, color: colors.textSecondary },
});
