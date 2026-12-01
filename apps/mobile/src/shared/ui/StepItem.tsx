import { Pressable, StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, fontWeight, radius, spacing, typography } from '../theme';
import { Icon } from './icons/Icon';

export type StepState = 'default' | 'done' | 'next' | 'current';

export interface StepItemProps {
  readonly number: number;
  readonly text: string;
  readonly state?: StepState;
  /** Step count, read only on the current step: "Passo 2 de 3, atual: …" (ACESSIBILIDADE.md). */
  readonly total?: number;
  /** "Aa" in the step-by-step: current 26/36, others 18/26 (P2, read from the counter). */
  readonly large?: boolean;
  /** Jumps to this step; without it the step is plain text. */
  readonly onPress?: () => void;
}

const BUBBLE_SIZE = 30;

function spokenLabel(number: number, text: string, state: StepState, total?: number): string {
  if (state === 'current') {
    return `Passo ${number}${total ? ` de ${total}` : ''}, atual: ${text}`;
  }
  if (state === 'done') return `Passo ${number}, feito: ${text}`;
  return `Passo ${number}: ${text}`;
}

/**
 * Recipe step (08-receita.html). The current one is outlined with a lime number and a larger
 * text (`stepBody`) so it can be read from the counter (A04); done steps are struck through.
 */
export function StepItem({
  number,
  text,
  state = 'default',
  total,
  large = false,
  onPress,
}: StepItemProps) {
  const current = state === 'current';
  const done = state === 'done';
  const body = (
    <>
      <View style={[styles.bubble, current && styles.currentBubble, done && styles.doneBubble]}>
        {done ? (
          <Icon name="check" size={16} color={colors.onPrimary} />
        ) : (
          <Text style={[styles.number, current && styles.currentNumber]}>{number}</Text>
        )}
      </View>
      <Text
        style={[
          styles.text,
          large && styles.largeText,
          current && (large ? styles.currentLargeText : styles.currentText),
          done && styles.doneText,
        ]}
      >
        {text}
      </Text>
    </>
  );
  const a11y = {
    accessibilityLabel: spokenLabel(number, text, state, total),
    accessibilityState: { selected: current },
    testID: `step-${number}`,
  };

  if (!onPress) {
    return (
      <View style={[styles.step, current && styles.current]} accessible {...a11y}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint="Ir para este passo"
      style={({ pressed }) => [styles.step, current && styles.current, pressed && styles.pressed]}
      {...a11y}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + spacing.xxs,
    padding: spacing.sm + spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    // Same as the fill, so the current step's outline never shifts the text.
    borderColor: colors.surface,
    backgroundColor: colors.surface,
  },
  current: { borderColor: colors.primary },
  pressed: { backgroundColor: colors.surfaceAlt },
  // min* (not fixed) so the step number still fits at 200% font (§1.6, #135).
  bubble: {
    minWidth: BUBBLE_SIZE,
    minHeight: BUBBLE_SIZE,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  currentBubble: { backgroundColor: colors.accent },
  doneBubble: { backgroundColor: colors.primary },
  number: { ...typography.caption, color: colors.textSecondary, ...fontWeight.bold },
  currentNumber: { color: colors.onAccent },
  text: { ...typography.body, flex: 1, color: colors.textSecondary },
  largeText: { ...typography.stepLarge },
  currentText: { ...typography.stepBody, color: colors.textPrimary },
  currentLargeText: { ...typography.stepBodyLarge, color: colors.textPrimary },
  doneText: { textDecorationLine: 'line-through' },
});
