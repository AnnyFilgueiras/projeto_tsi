import type { ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { borderWidth, colors, fontWeight, radius, spacing, typography } from '../theme';
import { ALLERGEN_TAG_TEXT } from './allergen/copy';

export interface IngredientRowProps {
  readonly name: string;
  readonly quantity?: string;
  /** The ingredient carries an allergen from the user's profile (§1.4c). */
  readonly restricted?: boolean;
  /**
   * Fixed note under a restricted ingredient, from `restrictedIngredientText` ("Leite · está nas
   * suas restrições"); defaults to the generic tag text.
   */
  readonly restrictedNote?: string;
  /** Right slot: a "Trocar" `SwapButton` on the recipe; an `AllergenSeal` inside the swaps sheet. */
  readonly trailing?: ReactNode;
}

// Fits "200 g" or "2 dentes" on one line and "3 colheres / de sopa" on two, so names stay aligned.
const QUANTITY_WIDTH = 96;
/** From 150% system font the quantity goes above the name, full width, instead of a thin column. */
const STACK_FONT_SCALE = 1.5;

/**
 * Ingredient line (08-receita.html): quantity first, in bold green, so the list can be scanned
 * while cooking. Quantity, name and note are read as one item ("200 g, Talharim de arroz").
 */
export function IngredientRow({
  name,
  quantity,
  restricted = false,
  restrictedNote,
  trailing,
}: IngredientRowProps) {
  const note = restricted ? (restrictedNote ?? ALLERGEN_TAG_TEXT) : null;
  const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
  return (
    <View style={[styles.row, restricted && styles.restricted]}>
      <View
        style={stacked ? styles.infoStacked : styles.info}
        accessible
        accessibilityLabel={[quantity, name, note].filter(Boolean).join(', ')}
      >
        {quantity ? (
          <Text style={[styles.quantity, !stacked && styles.quantityColumn]}>{quantity}</Text>
        ) : null}
        <View style={styles.text}>
          <Text style={styles.name}>{name}</Text>
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xxs,
    paddingHorizontal: spacing.sm + spacing.xs,
    paddingVertical: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    // Same as the fill: only a restricted row shows an outline, without shifting the text.
    borderColor: colors.surface,
    backgroundColor: colors.surface,
  },
  restricted: { borderColor: colors.allergenDanger },
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm + spacing.xxs },
  infoStacked: { flex: 1, gap: spacing.xxs },
  quantity: { ...typography.caption, color: colors.primary, ...fontWeight.bold },
  quantityColumn: { width: QUANTITY_WIDTH },
  text: { flexShrink: 1, flexGrow: 1 },
  name: { ...typography.body, color: colors.textPrimary, ...fontWeight.semibold },
  note: { ...typography.caption, color: colors.allergenDanger, ...fontWeight.semibold },
});
