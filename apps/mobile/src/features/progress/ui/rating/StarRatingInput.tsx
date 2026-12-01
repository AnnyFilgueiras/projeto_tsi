import { useRef } from 'react';
import { type AccessibilityActionEvent, Animated, Pressable, StyleSheet, View } from 'react-native';
import { formatStars } from '../../../../shared/format';
import { spacing, touchTarget } from '../../../../shared/theme';
import { MOTION_DURATION_MS, Star, type StarFill, useReducedMotion } from '../../../../shared/ui';
import { ratingCaption } from './rating-caption';

export interface StarRatingInputProps {
  /** Null until the user picks a score; 0 is a real score (RN05). */
  readonly value: number | null;
  readonly onChange: (stars: number) => void;
  readonly disabled?: boolean;
}

const STAR_COUNT = 5;
const STAR_SIZE = 44;
const STEP = 0.5;
const POP_UP_MS = 110;
const POP_DOWN_MS = Math.min(110, MOTION_DURATION_MS - POP_UP_MS);

/**
 * Half-star rating control (UX-02E, WCAG 2.5.8, H7).
 *
 * Sighted users tap any full 48 dp star target: tapping a different star picks its whole score,
 * and tapping the chosen star again toggles between full and half (the 1st star cycles
 * 1 → 0.5 → 0 → 1 so 0 stars stays reachable by touch, RN05). Screen readers see one adjustable
 * control that steps by 0.5 with TalkBack/VoiceOver swipe up/down.
 */
export function StarRatingInput({ value, onChange, disabled = false }: StarRatingInputProps) {
  const reduced = useReducedMotion();
  const scales = useRef(Array.from({ length: STAR_COUNT }, () => new Animated.Value(1))).current;

  function popStar(index: number) {
    if (reduced) return;
    const scale = scales[index];
    if (!scale) return;
    scale.stopAnimation();
    scale.setValue(1);
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.18, duration: POP_UP_MS, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: POP_DOWN_MS, useNativeDriver: true }),
    ]).start();
  }

  function handleAction(event: AccessibilityActionEvent) {
    if (disabled) return;
    const { actionName } = event.nativeEvent;
    if (actionName === 'increment' || actionName === 'decrement') {
      onChange(stepStarScore(value, actionName));
    }
  }

  const caption = ratingCaption(value);
  const valueText =
    value === null
      ? 'sem nota'
      : caption
        ? `${formatStars(value)} de 5, ${caption}`
        : `${formatStars(value)} de 5`;

  return (
    <View
      style={styles.stars}
      accessible
      focusable
      accessibilityRole="adjustable"
      accessibilityLabel="Sua nota"
      // Android Fabric converts accessibilityValue.{min,max,now} to integers (long): passing 0.5
      // throws "Loss of precision during arithmetic conversion". Use RN05's 0–10 half-point scale.
      accessibilityValue={{
        min: 0,
        max: STAR_COUNT * 2,
        now: value === null ? 0 : Math.round(value * 2),
        text: valueText,
      }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityState={{ disabled }}
      onAccessibilityAction={handleAction}
      testID="star-rating-input"
    >
      {Array.from({ length: STAR_COUNT }, (_, index) => {
        const whole = index + 1;
        return (
          <Pressable
            key={whole}
            testID={`star-${whole}`}
            disabled={disabled}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={() => {
              onChange(toggleStarScore(value, whole));
              popStar(index);
            }}
            style={styles.starButton}
          >
            <Animated.View style={{ transform: [{ scale: scales[index]! }] }}>
              <Star fill={fillOf(value, whole)} size={STAR_SIZE} />
            </Animated.View>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Score after tapping star `whole` (1–5). Stars 2–5 toggle full ↔ half; star 1 cycles
 * 1 → 0.5 → 0 → 1 so zero stars (RN05) stays reachable without a separate stepper.
 */
export function toggleStarScore(current: number | null, whole: number): number {
  if (whole === 1) {
    if (current === 1) return STEP;
    if (current === STEP) return 0;
    return 1;
  }
  return current === whole ? whole - STEP : whole;
}

/** Score after a TalkBack/VoiceOver adjustable step (±0.5, clamped to 0–5). */
export function stepStarScore(
  current: number | null,
  direction: 'increment' | 'decrement',
): number {
  if (direction === 'increment') {
    return current === null ? STEP : Math.min(STAR_COUNT, current + STEP);
  }
  return current === null ? 0 : Math.max(0, current - STEP);
}

function fillOf(value: number | null, whole: number): StarFill {
  if (value === null || value <= whole - 1) return 'empty';
  return value >= whole ? 'full' : 'half';
}

const styles = StyleSheet.create({
  stars: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  starButton: {
    width: touchTarget.min,
    height: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
