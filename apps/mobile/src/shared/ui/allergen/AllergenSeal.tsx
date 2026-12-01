import type { AllergenState } from '@panelada/allergen-rules/rules';
import type { Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, radius, spacing, touchTarget, typography } from '../../theme';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/registry';
import { SEAL_LABELS, sealAccessibilityLabel } from './copy';

const SEAL_HEIGHT = 28;
const ICON_SIZE = 14;

const APPEARANCE: Readonly<
  Record<AllergenState, { icon: IconName; color: string; background: string }>
> = {
  verified: { icon: 'check', color: colors.allergenSafe, background: colors.allergenSafeSoft },
  source_declared: {
    icon: 'half-circle',
    color: colors.allergenWarning,
    background: colors.allergenWarningSoft,
  },
  unverified: {
    icon: 'question',
    color: colors.allergenDanger,
    background: colors.allergenDangerSoft,
  },
};

export interface AllergenSealProps {
  readonly state: AllergenState;
  /** Icon only (dense lists); the full label is still read by screen readers. */
  readonly compact?: boolean;
  /**
   * Icon and text only, no tinted background: where the seal sits next to a dish name that must
   * lead (Discover card, UX-02). Text and color stay the fixed ones (A06).
   */
  readonly bare?: boolean;
  /**
   * Trailing "i" icon telling that the seal opens an explanation, where it must read as a button
   * (Recipe header, #140). Only drawn when `onPress` is set.
   */
  readonly showInfo?: boolean;
  /** Opens the sheet explaining the state; the screen that shows the seal owns that sheet. */
  readonly onPress?: () => void;
  /** The pressable seal, so the sheet it opens can hand the screen reader focus back to it. */
  readonly pressableRef?: Ref<View>;
}

export function AllergenSeal({
  state,
  compact = false,
  bare = false,
  showInfo = false,
  onPress,
  pressableRef,
}: AllergenSealProps) {
  const look = APPEARANCE[state];
  const body = (
    <View
      style={[
        styles.seal,
        compact && styles.compact,
        bare ? styles.bare : { backgroundColor: look.background },
      ]}
      testID={`allergen-seal-${state}`}
    >
      <Icon name={look.icon} size={ICON_SIZE} color={look.color} />
      {compact ? null : (
        <Text style={[styles.label, { color: look.color }]}>{SEAL_LABELS[state]}</Text>
      )}
      {showInfo && onPress ? <Icon name="info" size={ICON_SIZE} color={look.color} /> : null}
    </View>
  );

  if (!onPress) {
    return (
      <View accessible accessibilityRole="text" accessibilityLabel={sealAccessibilityLabel(state)}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      ref={pressableRef}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sealAccessibilityLabel(state)}
      accessibilityHint="Toque para ver detalhes"
      hitSlop={(touchTarget.min - SEAL_HEIGHT) / 2}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  seal: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: SEAL_HEIGHT,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  bare: { minHeight: 0, paddingHorizontal: 0, paddingVertical: 0 },
  compact: { minWidth: SEAL_HEIGHT, paddingHorizontal: spacing.xs, justifyContent: 'center' },
  label: { ...typography.caption, ...fontWeight.bold },
});
