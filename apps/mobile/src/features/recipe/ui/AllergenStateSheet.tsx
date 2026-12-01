import type { AllergenCode, AllergenState } from '@panelada/allergen-rules/rules';
import type { RefObject } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  BottomSheet,
  allergenLabel,
  colors,
  FAIL_CLOSED_TITLE,
  fontWeight,
  failClosedReasonText,
  typography,
} from '../../../shared';
import type { Recipe, RecipeSafety } from '../domain';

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

/**
 * What the recipe declares, by plain name ("Contém: leite, ovos"). D2 (#140): it lives in the
 * seal's sheet, not on the page, which the 08-receita.html layout keeps for cooking.
 */
export function allergenSummary(
  recipe: Pick<Recipe, 'allergens' | 'confirmedAllergenFree'>,
): string | null {
  if (recipe.allergens.length > 0) {
    const names = recipe.allergens.map((code: AllergenCode) => {
      // Plain name only (D7): "Leite (proteína do leite)" reads as "leite" in this summary.
      const label = allergenLabel(code).replace(/\s*\(.*\)$/, '');
      return label.charAt(0).toLowerCase() + label.slice(1);
    });
    return `Contém: ${names.join(', ')}`;
  }
  return recipe.confirmedAllergenFree ? 'Sem alérgenos, segundo a curadoria' : null;
}

export interface AllergenStateSheetProps {
  readonly state: AllergenState;
  /**
   * Fail-closed dish (A06): the sheet then explains the alert with the fixed title and reason,
   * which the Kitchen card only names (UX-02C).
   */
  readonly alert?: Pick<RecipeSafety, 'reasons' | 'matchedAllergens'> | null;
  /** The seal that opened the sheet; screen reader focus goes back to it on close. */
  readonly returnFocusTo?: RefObject<unknown>;
  /** `allergenSummary` of the recipe, shown under the meaning (recipe screen only). */
  readonly contents?: string | null;
  readonly onClose: () => void;
}

export function AllergenStateSheet({
  state,
  alert,
  returnFocusTo,
  contents,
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
      {contents ? <Text style={styles.contents}>{contents}</Text> : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  text: { ...typography.body, color: colors.textSecondary },
  contents: { ...typography.body, color: colors.textPrimary, ...fontWeight.semibold },
});
