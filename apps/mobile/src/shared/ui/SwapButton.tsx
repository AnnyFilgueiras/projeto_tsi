import type { Ref } from 'react';
import { Pressable, StyleSheet, Text, type View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../theme';
import { Icon } from './icons/Icon';

export interface SwapButtonProps {
  readonly onPress: () => void;
  /** e.g. "Ver trocas seguras para Berinjela". */
  readonly accessibilityLabel: string;
  readonly label?: string;
  /** The button, so the sheet it opens can hand the screen reader focus back to it. */
  readonly pressableRef?: Ref<View>;
}

/** Opens the safe-substitutions sheet of one ingredient. */
export function SwapButton({
  onPress,
  accessibilityLabel,
  label = 'Trocas',
  pressableRef,
}: SwapButtonProps) {
  return (
    <Pressable
      ref={pressableRef}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Icon name="swap" size={16} color={colors.primary} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min,
    minWidth: touchTarget.min,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderColor: colors.control,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.surfaceAlt },
  label: { ...typography.caption, color: colors.primary, ...fontWeight.semibold },
});
