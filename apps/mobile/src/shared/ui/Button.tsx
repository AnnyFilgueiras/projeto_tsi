import type { Ref } from 'react';
import { Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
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
import type { IconName } from './icons/registry';

export type ButtonVariant =
  'primary' | 'secondary' | 'ghost' | 'unlock' | 'danger' | 'dangerFilled';

export interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  /**
   * `md` = 48 dp (minimum target), `lg` = 56 dp (main CTA, recipe step navigation), `sm` = 40 dp
   * drawn for paired card actions, with a `hitSlop` that keeps the 48 dp touch area (§1.6).
   */
  readonly size?: ButtonSize;
  readonly icon?: IconName;
  readonly disabled?: boolean;
  /** While set, the button is disabled and shows this progress label (e.g. "Salvando…"). */
  readonly loadingLabel?: string;
  /** How many items the action applies to, shown as a lime pill after the label. */
  readonly count?: number;
  /**
   * When the visible label needs context to stand alone, e.g. "Continuar Pad Thai de Camarão" or
   * when `count` needs a noun ("Salvar e continuar, 4 itens").
   */
  readonly accessibilityLabel?: string;
  /** Not `ref`: React 18 strips it from function component props. Lets the owner move focus here. */
  readonly buttonRef?: Ref<View>;
  readonly testID?: string;
}

export type ButtonSize = 'sm' | 'md' | 'lg';

const SMALL_HEIGHT = 40;
const HEIGHT: Readonly<Record<ButtonSize, number>> = {
  sm: SMALL_HEIGHT,
  md: touchTarget.min,
  lg: touchTarget.comfortable,
};
const SMALL_SLOP = (touchTarget.min - SMALL_HEIGHT) / 2;

interface Look {
  readonly container: ViewStyle;
  readonly text: TextStyle;
}

const LOOKS: Readonly<Record<ButtonVariant, Look>> = {
  primary: { container: { backgroundColor: colors.primary }, text: { color: colors.onPrimary } },
  secondary: {
    container: {
      backgroundColor: colors.surface,
      borderWidth: borderWidth.regular,
      borderColor: colors.primaryOutline,
    },
    text: { color: colors.primary },
  },
  ghost: { container: {}, text: { color: colors.primary } },
  unlock: {
    container: { backgroundColor: colors.successUnlock },
    text: { color: colors.onPrimary },
  },
  danger: { container: {}, text: { color: colors.danger } },
  // 5.10:1 (onPrimary #F3E8CC on danger #B8231A, WCAG AA).
  dangerFilled: {
    container: { backgroundColor: colors.danger },
    text: { color: colors.onPrimary },
  },
};

// Disabled filled buttons sit on surfaceAlt with textSecondary (5.29:1, §1.2).
const DISABLED_LOOKS: Readonly<Record<ButtonVariant, Look>> = {
  primary: {
    container: { backgroundColor: colors.surfaceAlt },
    text: { color: colors.textSecondary },
  },
  unlock: {
    container: { backgroundColor: colors.surfaceAlt },
    text: { color: colors.textSecondary },
  },
  dangerFilled: {
    container: { backgroundColor: colors.surfaceAlt },
    text: { color: colors.textSecondary },
  },
  secondary: {
    container: {
      backgroundColor: colors.surface,
      borderWidth: borderWidth.regular,
      borderColor: colors.border,
    },
    text: { color: colors.textMuted },
  },
  ghost: { container: {}, text: { color: colors.textMuted } },
  danger: { container: {}, text: { color: colors.textMuted } },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  loadingLabel,
  count,
  accessibilityLabel,
  buttonRef,
  testID,
}: ButtonProps) {
  const busy = loadingLabel !== undefined;
  const inactive = disabled || busy;
  const look = inactive ? DISABLED_LOOKS[variant] : LOOKS[variant];
  const textColor = look.text.color as string;

  return (
    <Pressable
      ref={buttonRef}
      onPress={inactive ? undefined : onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy }}
      hitSlop={size === 'sm' ? { top: SMALL_SLOP, bottom: SMALL_SLOP } : undefined}
      style={({ pressed }) => [
        styles.base,
        { minHeight: HEIGHT[size] },
        look.container,
        pressed && styles.pressed,
      ]}
      testID={testID}
    >
      {icon ? <Icon name={icon} size={20} color={textColor} /> : null}
      <Text style={[styles.label, look.text]}>{busy ? loadingLabel : label}</Text>
      {count !== undefined && !busy ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  pressed: { opacity: 0.85 },
  label: { ...typography.button, textAlign: 'center', flexShrink: 1 },
  // Lime only ever sits on the primary green with `onAccent` text (§1.2).
  count: {
    minWidth: spacing.lg,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  countText: { ...typography.caption, ...fontWeight.bold, color: colors.onAccent },
});
