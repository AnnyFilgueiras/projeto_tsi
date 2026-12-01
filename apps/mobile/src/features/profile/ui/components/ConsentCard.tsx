import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import {
  Checkbox,
  Icon,
  MOTION_FEEDBACK_MS,
  announce,
  focusAccessibility,
  useReducedMotion,
} from '../../../../shared/ui';

export interface ConsentCardProps {
  readonly accepted: boolean;
  readonly onChange: (accepted: boolean) => void;
  /** Set after a save attempt without consent. */
  readonly invalid: boolean;
  /**
   * Bumped on every blocked save: the card shakes once, the error is announced and the
   * screen-reader focus moves to the checkbox (UX-02, #137). Omitted by the Profile sheet.
   */
  readonly attempt?: number;
  readonly disabled?: boolean;
}

const MISSING = 'Marque o consentimento para salvar.';
const SHAKE = [-6, 6, -6, 6, 0];

/**
 * Explicit LGPD consent for sensitive health data (RN09, A05). The text keeps only what the law
 * needs the user to know before agreeing: purpose, protection and how to revoke.
 * Shared by onboarding and the Profile (#78).
 */
export function ConsentCard({
  accepted,
  onChange,
  invalid,
  attempt = 0,
  disabled = false,
}: ConsentCardProps) {
  const reduced = useReducedMotion();
  const checkboxRef = useRef<View>(null);
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!invalid || attempt === 0) return;
    announce(MISSING);
    const cancelFocus = focusAccessibility(checkboxRef);
    if (reduced) return cancelFocus;
    const step = MOTION_FEEDBACK_MS / SHAKE.length;
    const animation = Animated.sequence(
      SHAKE.map((toValue) =>
        Animated.timing(shake, { toValue, duration: step, useNativeDriver: true }),
      ),
    );
    animation.start();
    return () => {
      cancelFocus();
      animation.stop();
      shake.setValue(0);
    };
    // Keyed on `attempt` alone: re-rendering with the same blocked attempt must not shake again.
  }, [attempt]);

  return (
    <Animated.View
      style={[
        styles.card,
        invalid ? styles.invalid : styles.idle,
        { transform: [{ translateX: shake }] },
      ]}
      testID="consent-card"
    >
      <View style={styles.info}>
        <Icon name="lock" size={20} color={colors.allergenWarning} />
        <Text style={styles.text}>
          Dado de saúde: usamos só para filtrar sugestões, fica cifrado e você pode remover no
          Perfil.
        </Text>
      </View>
      <Checkbox
        ref={checkboxRef}
        label="Concordo com o uso das minhas restrições"
        checked={accepted}
        onChange={onChange}
        disabled={disabled}
      />
      {invalid ? (
        <Text style={styles.error} accessibilityRole="alert">
          {MISSING}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    backgroundColor: colors.surface,
  },
  idle: { borderColor: colors.allergenWarning },
  invalid: { borderColor: colors.allergenDanger },
  info: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  text: { ...typography.caption, flex: 1, color: colors.textPrimary },
  error: {
    ...typography.caption,
    color: colors.allergenDanger,
    ...fontWeight.semibold,
  },
});
