import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  StepItem,
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
  type StepState,
  useReducedMotionSetting,
} from '../../../shared';
import { RECIPE_COPY } from './copy';
import { StepTrack } from './StepTrack';

export interface StepsViewProps {
  readonly steps: readonly string[];
  /** null while the dish is not "em preparo": steps are readable but none is highlighted. */
  readonly currentStep: number | null;
  readonly onSelectStep: (index: number) => void;
  /** "Aa": larger step text, kept by the screen until the recipe is left. */
  readonly large: boolean;
  readonly onToggleLarge: () => void;
  /** First time the steps show on this screen: "Aa" pulses once to be noticed (#140). */
  readonly pulseLarge?: boolean;
  /** "Concluir" before the last step (the last one offers it in the footer). */
  readonly onFinish: () => void;
  /** y of each step inside this view, so the screen can scroll the current one into view. */
  readonly onStepLayout?: (index: number, y: number) => void;
}

const MINI_HEIGHT = 34;
// Same arrival ring as the Discover hint badge: two 1.2 s rings, well under 5 s (WCAG 2.2.2).
const PULSE_MS = 1200;
const PULSE_COUNT = 2;
const PULSE_SCALE = 1.25;
const MINI_SLOP = (touchTarget.min - MINI_HEIGHT) / 2;

function stateOf(index: number, current: number | null): StepState {
  if (current === null) return 'default';
  if (index < current) return 'done';
  if (index === current) return 'current';
  return 'next';
}

export function StepsView({
  steps,
  currentStep,
  onSelectStep,
  large,
  onToggleLarge,
  pulseLarge = false,
  onFinish,
  onStepLayout,
}: StepsViewProps) {
  const cooking = currentStep !== null;
  const last = currentStep !== null && currentStep >= steps.length - 1;
  return (
    <View style={styles.container}>
      {cooking ? (
        <View style={styles.head}>
          <View style={styles.headRow}>
            <Text style={styles.counter}>
              {RECIPE_COPY.stepCounter(currentStep + 1, steps.length)}
            </Text>
            <View style={styles.actions}>
              <MiniButton
                label="Aa"
                accessibilityLabel={RECIPE_COPY.largeText}
                selected={large}
                pulse={pulseLarge}
                onPress={onToggleLarge}
                testID="large-text"
              />
              {last ? null : (
                <MiniButton label={RECIPE_COPY.finish} onPress={onFinish} testID="finish-early" />
              )}
            </View>
          </View>
          <StepTrack current={currentStep} total={steps.length} />
        </View>
      ) : null}
      {steps.map((text, index) => (
        <View key={index} onLayout={(event) => onStepLayout?.(index, event.nativeEvent.layout.y)}>
          <StepItem
            number={index + 1}
            text={text}
            total={steps.length}
            state={stateOf(index, currentStep)}
            large={large}
            onPress={cooking ? () => onSelectStep(index) : undefined}
          />
        </View>
      ))}
    </View>
  );
}

interface MiniButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly accessibilityLabel?: string;
  /** Toggle buttons ("Aa") report their state: "Letra grande, botão, selecionado". */
  readonly selected?: boolean;
  /** Plays the arrival ring once on mount. */
  readonly pulse?: boolean;
  readonly testID?: string;
}

/** 34 dp outlined button drawn small next to the counter, with a 48 dp touch area (§1.6). */
function MiniButton({
  label,
  onPress,
  accessibilityLabel,
  selected,
  pulse: pulseProp = false,
  testID,
}: MiniButtonProps) {
  // Read once: the screen flips the flag right after the first show, which must not cut the ring.
  const pulse = useRef(pulseProp).current;
  const reduced = useReducedMotionSetting();
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Wait for the setting so a reduced-motion user never sees the first frames of the ring.
    if (!pulse || reduced !== false) return;
    const animation = Animated.loop(
      Animated.timing(ring, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
      { iterations: PULSE_COUNT },
    );
    animation.start(() => ring.setValue(0));
    return () => animation.stop();
  }, [pulse, reduced, ring]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      hitSlop={MINI_SLOP}
      style={({ pressed }) => [styles.mini, selected && styles.miniOn, pressed && styles.pressed]}
      testID={testID}
    >
      {pulse ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              // Invisible at rest, so the ring is gone once the two pulses end.
              opacity: ring.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.9, 0] }),
              transform: [
                { scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, PULSE_SCALE] }) },
              ],
            },
          ]}
        />
      ) : null}
      <Text style={[styles.miniText, selected && styles.miniTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, paddingHorizontal: spacing.md },
  head: { gap: spacing.sm, paddingBottom: spacing.xs },
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  counter: { ...typography.body, color: colors.primary, ...fontWeight.bold },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  mini: {
    minHeight: MINI_HEIGHT,
    minWidth: touchTarget.min - spacing.xs,
    paddingHorizontal: spacing.sm + spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
  },
  ring: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.sm,
    borderWidth: borderWidth.regular,
    borderColor: colors.accent,
  },
  miniOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { backgroundColor: colors.surfaceAlt },
  miniText: { ...typography.caption, color: colors.primary, ...fontWeight.bold },
  miniTextOn: { color: colors.onPrimary },
});
