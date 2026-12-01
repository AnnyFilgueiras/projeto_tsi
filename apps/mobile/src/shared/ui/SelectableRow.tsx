import { type ReactNode, useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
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
import { MOTION_DURATION_MS, useReducedMotion } from './motion';

export interface SelectableRowProps {
  /** Shown in bold. */
  readonly title: string;
  /** Second line ("intolerância", "Japão, Ásia"). */
  readonly detail?: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  /** `chip`: wraps with its neighbours, check first. `row`: full width, check last. */
  readonly layout?: 'chip' | 'row';
  /** Decorative lead (a flag); hidden from screen readers by its owner. */
  readonly leading?: ReactNode;
  /** Small bounce when it becomes selected (onboarding chips). */
  readonly pop?: boolean;
  /**
   * The row sits on a `surface` sheet (Profile, #143): unselected rows take the darker creme
   * `background` fill instead, or they would melt into the sheet. The check ring still carries
   * the 3:1 control contrast (1.4.11), so no outline is needed.
   */
  readonly onSurface?: boolean;
  /** Why a disabled row cannot change, e.g. the last checked option of a required choice. */
  readonly accessibilityHint?: string;
  readonly testID?: string;
}

const CHECK = 20;
const POP_FRAMES = [0.92, 1.05, 1];

/**
 * Multi-select option of the onboarding (UX-02, #137): unselected is a plain light creme; selected
 * turns soft lime with a thin green outline and a filled check. Read as one checkbox, title and
 * detail together ("Lactose, intolerância").
 */
export function SelectableRow({
  title,
  detail,
  selected,
  onPress,
  disabled = false,
  layout = 'chip',
  leading,
  pop = false,
  onSurface = false,
  accessibilityHint,
  testID,
}: SelectableRowProps) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const wasSelected = useRef(selected);

  useEffect(() => {
    const justSelected = selected && !wasSelected.current;
    wasSelected.current = selected;
    if (!pop || reduced || !justSelected) return;
    const step = MOTION_DURATION_MS / POP_FRAMES.length;
    const animation = Animated.sequence(
      POP_FRAMES.map((toValue) =>
        Animated.timing(scale, { toValue, duration: step, useNativeDriver: true }),
      ),
    );
    animation.start();
    return () => animation.stop();
  }, [selected, pop, reduced, scale]);

  const check = (
    <View style={[styles.check, selected ? styles.checkOn : styles.checkOff]}>
      {selected ? <Icon name="check" size={14} color={colors.onPrimary} /> : null}
    </View>
  );
  const row = layout === 'row';

  return (
    <Animated.View style={[row ? styles.rowSlot : styles.chipSlot, { transform: [{ scale }] }]}>
      <Pressable
        onPress={disabled ? undefined : onPress}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityLabel={detail ? `${title}, ${detail}` : title}
        accessibilityState={{ checked: selected, disabled }}
        accessibilityHint={accessibilityHint}
        style={({ pressed }) => [
          styles.base,
          row ? styles.row : styles.chip,
          selected ? styles.on : onSurface ? styles.offOnSurface : styles.off,
          pressed && styles.pressed,
        ]}
        testID={testID}
      >
        {row ? leading : check}
        <View style={row ? styles.rowText : styles.chipText}>
          <Text style={[styles.title, selected && styles.titleOn]}>{title}</Text>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
        </View>
        {row ? check : null}
      </Pressable>
    </Animated.View>
  );
}

const outline: ViewStyle = { borderWidth: borderWidth.regular };

const styles = StyleSheet.create({
  chipSlot: { flexGrow: 1 },
  rowSlot: { alignSelf: 'stretch' },
  base: {
    ...outline,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    minHeight: touchTarget.min,
  },
  chip: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md - spacing.xs,
  },
  row: { gap: spacing.md - spacing.xs, minHeight: 60, padding: spacing.md - spacing.xs },
  // No border colour when idle: the check ring carries the 3:1 control contrast (1.4.11).
  off: { backgroundColor: colors.surface, borderColor: colors.surface },
  offOnSurface: { backgroundColor: colors.background, borderColor: colors.background },
  on: { backgroundColor: colors.primarySoft, borderColor: colors.primaryOutline },
  pressed: { opacity: 0.85 },
  check: {
    width: CHECK,
    height: CHECK,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOff: { borderColor: colors.control, backgroundColor: colors.surface },
  checkOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  // Only full-width rows use `flex: 1` (flexBasis 0); chips must keep their text's intrinsic width
  // so `flexWrap: 'wrap'` lays them out without collapsing into narrow columns.
  rowText: { flex: 1, minWidth: 0 },
  chipText: { flexShrink: 1, minWidth: 0 },
  title: { ...typography.button, ...fontWeight.bold, color: colors.textPrimary },
  titleOn: { color: colors.primary },
  detail: { ...typography.caption, ...fontWeight.semibold, color: colors.textSecondary },
});
