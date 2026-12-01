import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../theme';
import { Button } from '../Button';
import { ForgottenPot } from '../pot/ForgottenPot';
import { Pot } from '../pot/Pot';
import type { PotState } from '../pot/pot-states';

export interface PotStateViewProps {
  /** `forgotten` = empty list; any other value is handed to the hero pot (burnt, swap, loading). */
  readonly pot: PotState | 'forgotten';
  /** Small label above the title, e.g. `POT_COPY.burntOverline`. */
  readonly overline?: string;
  readonly title: string;
  /** Empty string = title only (the Collection's empty state is one sentence). */
  readonly message: string;
  /** The constructive CTA (§1.5); while `busyLabel` is set it shows that label instead. */
  readonly actionLabel: string;
  readonly onAction: () => void;
  readonly busyLabel?: string;
  /** Optional second way out, drawn as an outlined button (e.g. "Ir para a Cozinha"). */
  readonly secondaryActionLabel?: string;
  readonly onSecondaryAction?: () => void;
  /** Error screens: overline in `danger` and the text announced as soon as it appears. */
  readonly alert?: boolean;
  readonly testID?: string;
}

/**
 * Full-screen state with the pot (UX-02, 05-cozinha.html): empty, failure and the pot swap after
 * "Tentar novamente". The illustration is decorative; the text carries the meaning.
 */
export function PotStateView({
  pot,
  overline,
  title,
  message,
  actionLabel,
  onAction,
  busyLabel,
  secondaryActionLabel,
  onSecondaryAction,
  alert = false,
  testID,
}: PotStateViewProps) {
  return (
    <View style={styles.container} testID={testID}>
      <View style={styles.art}>{pot === 'forgotten' ? <ForgottenPot /> : <Pot state={pot} />}</View>
      <View
        style={styles.copy}
        // An error is one announced element ("Não deu para abrir sua cozinha. Tente de novo.");
        // otherwise the title stays a separate header the reader can jump to.
        accessible={alert}
        accessibilityRole={alert ? 'alert' : undefined}
        accessibilityLiveRegion={alert ? 'assertive' : 'none'}
        accessibilityLabel={alert ? `${title}. ${message}` : undefined}
      >
        {overline ? (
          <Text style={[styles.overline, alert && styles.alertOverline]}>{overline}</Text>
        ) : null}
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
      <Button label={actionLabel} size="lg" loadingLabel={busyLabel} onPress={onAction} />
      {secondaryActionLabel && onSecondaryAction ? (
        <Button
          label={secondaryActionLabel}
          size="lg"
          variant="secondary"
          onPress={onSecondaryAction}
        />
      ) : null}
    </View>
  );
}

const ART_MAX_WIDTH = 220;

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  art: { width: '100%', maxWidth: ART_MAX_WIDTH, alignSelf: 'center' },
  copy: { gap: spacing.xs, alignItems: 'center' },
  overline: {
    ...typography.overline,
    color: colors.primary,
    letterSpacing: 1.5,
    textAlign: 'center',
  },
  alertOverline: { color: colors.danger },
  title: { ...typography.title, color: colors.textPrimary, textAlign: 'center' },
  message: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
});
