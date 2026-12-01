import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../../../shared/theme';
import { Button, Pot, announce, usePotFlow } from '../../../../shared/ui';
import { ONBOARDING_COPY } from './copy';
import { StepFrame, StepHeading } from './StepFrame';
import type { StepError } from './step-error';

export interface WelcomeStepProps {
  readonly busy: boolean;
  readonly error: StepError | null;
  /** One line under the title after a lost session (#168); an error takes its place. */
  readonly sessionEnded?: boolean;
  readonly onStart: () => void;
}

const COPY = ONBOARDING_COPY.welcome;

/**
 * Step 1 (UX-02 prototype 01): the hero pot in the middle, text and action below where the thumb
 * reaches. Loading lifts the lid; any error burns the pot under a direct title; "Tentar novamente"
 * swaps the pot for a fresh one and loads again.
 */
export function WelcomeStep({ busy, error, sessionEnded = false, onStart }: WelcomeStepProps) {
  const pot = usePotFlow(busy ? 'busy' : (error ?? 'idle'));
  const swapping = pot.state === 'swap';
  const failure = !busy && !swapping && error ? COPY.errors[error] : null;

  // Status changes are spoken; the focus stays on the button (WCAG 4.1.3).
  useEffect(() => {
    if (busy && !swapping) announce(COPY.announceLoading);
  }, [busy, swapping]);
  useEffect(() => {
    if (failure) announce(failure.announce);
  }, [failure]);
  useEffect(() => {
    if (sessionEnded) announce(COPY.sessionEnded);
  }, [sessionEnded]);

  function press() {
    if (error) {
      announce(COPY.announceRetry);
      pot.retry();
    }
    onStart();
  }

  const loadingLabel = swapping ? COPY.swapping : busy ? COPY.loading : undefined;

  return (
    <StepFrame
      step={1}
      footer={
        <>
          <Button
            label={failure ? ONBOARDING_COPY.retry : COPY.start}
            variant={failure ? 'dangerFilled' : 'primary'}
            size="lg"
            onPress={press}
            loadingLabel={loadingLabel}
          />
          {failure ? null : <Text style={styles.note}>{COPY.note}</Text>}
        </>
      }
    >
      <View style={styles.stage}>
        <Pot state={pot.state} size="hero" />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.overline, failure && styles.overlineAlert]}>
          {failure ? ONBOARDING_COPY.burnt : COPY.brand}
        </Text>
        <StepHeading step={1} title={failure?.title ?? COPY.title} variant="display" />
        {failure ? (
          <Text style={styles.detail}>{failure.detail}</Text>
        ) : sessionEnded ? (
          <Text style={styles.detail}>{COPY.sessionEnded}</Text>
        ) : null}
      </View>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, justifyContent: 'center' },
  copy: { gap: spacing.xs + spacing.xxs, alignItems: 'center' },
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  overlineAlert: { color: colors.danger },
  detail: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
  note: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
});
