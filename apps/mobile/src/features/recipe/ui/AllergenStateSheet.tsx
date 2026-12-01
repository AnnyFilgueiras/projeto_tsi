import type { AllergenState } from '@panelada/allergen-rules/rules';
import type { RefObject } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  BottomSheet,
  colors,
  FAIL_CLOSED_TITLE,
  failClosedReasonText,
  typography,
} from '../../../shared';
import type { RecipeSafety } from '../domain';

// One plain sentence per state (D7): what the seal means, without vocabulary counts.
const MEANING: Readonly<Record<AllergenState, { title: string; text: string }>> = {
  verified: {
    title: 'Verificado',
    text: 'A curadoria conferiu os alérgenos desta receita.',
  },
  source_declared: {
    title: 'Declarado pela fonte',
    text: 'A lista veio da fonte original e ainda não foi conferida pela curadoria.',
  },
  unverified: {
    title: 'Não verificado',
    text: 'Os alérgenos desta receita ainda não foram conferidos.',
  },
};

export interface AllergenStateSheetProps {
  readonly state: AllergenState;
  /**
   * Fail-closed dish (A06): the sheet then explains the alert with the fixed title and reason,
   * which the Kitchen card only names (UX-02C).
   */
  readonly alert?: Pick<RecipeSafety, 'reasons' | 'matchedAllergens'> | null;
  /** The seal that opened the sheet; screen reader focus goes back to it on close. */
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onClose: () => void;
}

export function AllergenStateSheet({
  state,
  alert,
  returnFocusTo,
  onClose,
}: AllergenStateSheetProps) {
  const meaning = alert
    ? {
        title: FAIL_CLOSED_TITLE,
        text: failClosedReasonText(alert.reasons, alert.matchedAllergens),
      }
    : MEANING[state];
  return (
    <BottomSheet
      visible
      onClose={onClose}
      overline="Alérgenos"
      title={meaning.title}
      returnFocusTo={returnFocusTo}
    >
      <Text style={styles.text}>{meaning.text}</Text>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  text: { ...typography.body, color: colors.textSecondary },
});
