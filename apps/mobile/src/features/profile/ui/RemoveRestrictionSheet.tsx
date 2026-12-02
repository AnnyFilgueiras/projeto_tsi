import type { RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, spacing, typography } from '../../../shared/theme';
import { ActionSheet, Button, Icon } from '../../../shared/ui';
import { PROFILE_COPY } from './copy';
import type { SheetError } from './sheet-error';

export interface RemoveRestrictionSheetProps {
  readonly visible: boolean;
  /** Name of the restriction being removed; kept while the sheet slides out. */
  readonly name: string;
  /** Removing the last restriction also withdraws the LGPD consent (RN09). */
  readonly isLast: boolean;
  readonly busy: boolean;
  readonly error: SheetError | null;
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function RemoveRestrictionSheet({
  visible,
  name,
  isLast,
  busy,
  error,
  returnFocusTo,
  onConfirm,
  onCancel,
}: RemoveRestrictionSheetProps) {
  return (
    <ActionSheet
      visible={visible}
      title={PROFILE_COPY.removeTitle(name)}
      onRequestClose={busy ? noop : onCancel}
      returnFocusTo={returnFocusTo}
      errorMessage={!busy && error ? PROFILE_COPY.errors[error] : null}
      testID="remove-restriction-sheet"
      actions={
        <>
          <Button
            label={error ? PROFILE_COPY.retry : PROFILE_COPY.remove}
            variant="dangerFilled"
            size="lg"
            onPress={onConfirm}
            loadingLabel={busy ? PROFILE_COPY.removing : undefined}
          />
          <Button
            label={PROFILE_COPY.cancel}
            variant="secondary"
            size="lg"
            onPress={onCancel}
            disabled={busy}
          />
        </>
      }
    >
      <Text style={styles.body}>{PROFILE_COPY.removeBody(name)}</Text>
      {isLast ? (
        // Read right after the body, as its own sentence (07-perfil.html, "Remover a última").
        <View style={styles.warn}>
          <Icon name="lock" size={16} color={colors.allergenWarning} />
          <Text style={styles.warnText}>{PROFILE_COPY.removeRevokesConsent}</Text>
        </View>
      ) : null}
    </ActionSheet>
  );
}

function noop() {}

const styles = StyleSheet.create({
  body: { ...typography.body, color: colors.textPrimary },
  warn: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  warnText: {
    ...typography.caption,
    ...fontWeight.bold,
    flex: 1,
    color: colors.allergenWarning,
  },
});
