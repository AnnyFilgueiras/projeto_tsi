import type { AllergenCode } from '@panelada/allergen-rules/rules';
import { useEffect, useRef, useState } from 'react';
import type { ScrollView } from 'react-native';
import {
  ALLERGEN_LABELS,
  AllergenGroupIcon,
  Button,
  useAnnounceOnChange,
  usePotFlow,
} from '../../../../shared/ui';
import { AllergenPicker } from '../components/AllergenPicker';
import { ConsentCard } from '../components/ConsentCard';
import { ONBOARDING_COPY, summarize } from './copy';
import { FooterHint, PotStrip } from './OnboardingFooter';
import { StepFrame } from './StepFrame';
import type { StepError } from './step-error';

export interface RestrictionsStepProps {
  readonly picked: readonly AllergenCode[];
  readonly consent: boolean;
  readonly consentInvalid: boolean;
  readonly busy: boolean;
  readonly error: StepError | null;
  readonly onToggle: (code: AllergenCode) => void;
  readonly onConsentChange: (accepted: boolean) => void;
  readonly onNone: () => void;
  readonly onSave: () => void;
  readonly onBack: () => void;
}

const COPY = ONBOARDING_COPY.restrictions;
const TOKENS_SHOWN = 3;

/**
 * Step 2 (UX-02 prototype 02): grouped allergen chips with the LGPD consent at the end of the list
 * and a single footer action, "Não tenho restrições" while nothing is picked and "Salvar e
 * continuar" with the count afterwards. The footer's mini pot saves, burns on error and is swapped
 * on retry; the selection is never lost.
 */
export function RestrictionsStep(props: RestrictionsStepProps) {
  const { picked, busy, error, consentInvalid } = props;
  const count = picked.length;
  const scrollRef = useRef<ScrollView>(null);
  const [attempts, setAttempts] = useState(0);
  const pot = usePotFlow(busy ? 'busy' : (error ?? 'idle'), { size: 'mini' });
  const saving = busy || pot.state === 'swap';
  const failed = !saving && error !== null;
  const summary = count > 0 ? strip(props, saving) : null;
  // Announced from here, not from the strip: the strip mounts with the first pick, whose summary
  // must be spoken too ("1 item fora da panela").
  useAnnounceOnChange(summary ? (summary.announcement ?? summary.body) : null);

  // The consent card sits below a long chip list: after a blocked save, scroll it into view so
  // the button never looks like it did nothing.
  useEffect(() => {
    if (consentInvalid) scrollRef.current?.scrollToEnd({ animated: true });
  }, [attempts, consentInvalid]);

  function save() {
    setAttempts((n) => n + 1);
    if (error) pot.retry();
    props.onSave();
  }

  return (
    <StepFrame
      step={2}
      title={COPY.title}
      scrollRef={scrollRef}
      onBack={props.onBack}
      locked={saving}
      footer={
        !summary ? (
          <>
            <FooterHint>{COPY.noneHint}</FooterHint>
            <Button label={COPY.none} variant="secondary" size="lg" onPress={props.onNone} />
          </>
        ) : (
          <>
            <PotStrip pot={pot.state} {...summary} />
            <Button
              label={failed ? ONBOARDING_COPY.retry : COPY.save}
              variant={failed ? 'dangerFilled' : 'primary'}
              size="lg"
              onPress={save}
              loadingLabel={saving ? ONBOARDING_COPY.saving : undefined}
              count={failed ? undefined : count}
              accessibilityLabel={failed || saving ? undefined : COPY.saveLabel(count)}
            />
          </>
        )
      }
    >
      <AllergenPicker selected={picked} onToggle={props.onToggle} disabled={saving} />
      {count > 0 ? (
        <ConsentCard
          accepted={props.consent}
          onChange={props.onConsentChange}
          invalid={consentInvalid}
          attempt={attempts}
          disabled={saving}
        />
      ) : null}
    </StepFrame>
  );
}

function strip(props: RestrictionsStepProps, saving: boolean) {
  const { picked, error, consentInvalid } = props;
  const n = picked.length;
  if (saving)
    return { head: COPY.savingHead, body: COPY.count(n), announcement: COPY.announceSaving };
  if (error) return { head: ONBOARDING_COPY.burnt, body: COPY.errors[error], alert: true };
  // The consent card announces this one itself, together with moving the focus to it.
  if (consentInvalid)
    return { head: COPY.missingHead, body: COPY.missingBody, alert: true, announcement: '' };
  return {
    head: COPY.out,
    body: summarize(picked.map((code) => ALLERGEN_LABELS[code].name)),
    announcement: COPY.count(n),
    tokens: picked.slice(-TOKENS_SHOWN).map((code) => ({
      key: code,
      node: <AllergenGroupIcon group={ALLERGEN_LABELS[code].group} size={20} />,
    })),
    extra: Math.max(0, n - TOKENS_SHOWN),
  };
}
