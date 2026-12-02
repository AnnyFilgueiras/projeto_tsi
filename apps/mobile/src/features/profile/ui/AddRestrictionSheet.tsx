import type { AllergenCode } from '@panelada/allergen-rules/rules';
import type { RefObject } from 'react';
import { ActionSheet, Button } from '../../../shared/ui';
import { AllergenPicker } from './components/AllergenPicker';
import { ConsentCard } from './components/ConsentCard';
import { PROFILE_COPY } from './copy';
import type { SheetError } from './sheet-error';

export interface AddRestrictionSheetProps {
  readonly visible: boolean;
  /** Active codes, left out of the picker. */
  readonly active: readonly AllergenCode[];
  readonly picked: readonly AllergenCode[];
  /** Without an active restriction there is no consent on record, so it must be asked again. */
  readonly needsConsent: boolean;
  readonly consent: boolean;
  readonly consentInvalid: boolean;
  /** Bumped on every save blocked by the missing consent: shakes and focuses the card. */
  readonly attempt: number;
  readonly busy: boolean;
  readonly error: SheetError | null;
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onToggle: (code: AllergenCode) => void;
  readonly onConsentChange: (accepted: boolean) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

/**
 * Same search and chips as onboarding step 2, only with what is not active yet. "Salvar" stays
 * tappable without the consent, like in onboarding (#137): tapping it explains what is missing
 * instead of looking broken.
 */
export function AddRestrictionSheet(props: AddRestrictionSheetProps) {
  const { busy, error, picked } = props;
  const count = picked.length;
  return (
    <ActionSheet
      visible={props.visible}
      title={PROFILE_COPY.addRestriction}
      onRequestClose={busy ? noop : props.onCancel}
      returnFocusTo={props.returnFocusTo}
      errorMessage={!busy && error ? PROFILE_COPY.errors[error] : null}
      testID="add-restriction-sheet"
      // Pinned, not at the end of the long picker: its "marque o consentimento" error must be
      // visible right where Salvar was pressed.
      footer={
        props.needsConsent && count > 0 ? (
          <ConsentCard
            accepted={props.consent}
            onChange={props.onConsentChange}
            invalid={props.consentInvalid}
            attempt={props.attempt}
            disabled={busy}
          />
        ) : null
      }
      actions={
        <>
          <Button
            label={error ? PROFILE_COPY.retry : PROFILE_COPY.save}
            variant={error ? 'dangerFilled' : 'primary'}
            size="lg"
            onPress={props.onSave}
            disabled={count === 0}
            loadingLabel={busy ? PROFILE_COPY.saving : undefined}
            count={error || count === 0 ? undefined : count}
            accessibilityLabel={
              error || busy || count === 0 ? undefined : PROFILE_COPY.saveLabel(count)
            }
          />
          <Button
            label={PROFILE_COPY.cancel}
            variant="secondary"
            size="lg"
            onPress={props.onCancel}
            disabled={busy}
          />
        </>
      }
    >
      <AllergenPicker
        selected={picked}
        onToggle={props.onToggle}
        hidden={props.active}
        disabled={busy}
        // The sheet is `surface`: idle chips take the darker creme to stay visible.
        onSurface
      />
    </ActionSheet>
  );
}

function noop() {}
