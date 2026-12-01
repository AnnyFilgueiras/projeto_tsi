import type { AllergenCode, ClassificationReason } from '@panelada/allergen-rules/rules';
import type { Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, fontWeight, radius, spacing, typography } from '../../theme';
import { Icon } from '../icons/Icon';
import { FAIL_CLOSED_TITLE, failClosedReasonText } from './copy';

export interface FailClosedAlertProps {
  /** `Classification.reasons` from `classifyRecipe`. */
  readonly reasons: readonly ClassificationReason[];
  /** `Classification.matchedAllergens`, named in the message on a profile match. */
  readonly matchedAllergens?: readonly AllergenCode[];
  /**
   * Compact repeats only the title above the completion button; the full alert at the top of
   * the screen is the one read first, so the repeat is not announced as a second alert.
   */
  readonly size?: 'default' | 'compact';
  /**
   * The alert itself (the accessible node), so a screen can put the screen reader on it first:
   * focusing a plain wrapper does nothing on Android.
   */
  readonly alertRef?: Ref<View>;
}

/**
 * Blocking food-safety alert (A06, RN08), in the calm style of 08-receita.html: light card, red
 * outline and title. Intentionally has no close button and no collapsed state at the top:
 * ambiguity here is a health risk.
 */
export function FailClosedAlert({
  reasons,
  matchedAllergens = [],
  size = 'default',
  alertRef,
}: FailClosedAlertProps) {
  const compact = size === 'compact';
  const reason = failClosedReasonText(reasons, matchedAllergens);
  return (
    <View
      ref={alertRef}
      style={[styles.alert, compact && styles.compact]}
      accessible
      accessibilityRole={compact ? 'text' : 'alert'}
      accessibilityLabel={compact ? FAIL_CLOSED_TITLE : `${FAIL_CLOSED_TITLE}. ${reason}`}
      testID={compact ? 'fail-closed-alert-compact' : 'fail-closed-alert'}
    >
      <Icon name="warning" size={16} color={colors.allergenDanger} />
      <View style={styles.text}>
        <Text style={styles.title}>{FAIL_CLOSED_TITLE}</Text>
        {compact ? null : <Text style={styles.body}>{reason}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  alert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingVertical: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.allergenDanger,
    backgroundColor: colors.surface,
  },
  compact: { paddingHorizontal: spacing.sm + spacing.xxs, paddingVertical: spacing.sm },
  text: { flex: 1, gap: spacing.xxs },
  title: { ...typography.caption, color: colors.allergenDanger, ...fontWeight.bold },
  body: { ...typography.caption, color: colors.textSecondary },
});
