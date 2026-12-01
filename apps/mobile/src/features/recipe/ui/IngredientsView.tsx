import type { AllergenCode } from '@panelada/allergen-rules/rules';
import type { Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  IngredientRow,
  SwapButton,
  colors,
  fontWeight,
  radius,
  restrictedIngredientText,
  spacing,
  typography,
} from '../../../shared';
import type { Recipe, RecipeIngredient } from '../domain';
import { RECIPE_COPY } from './copy';

export interface IngredientsViewProps {
  readonly recipe: Recipe;
  readonly restrictions: readonly AllergenCode[];
  readonly restrictedIngredientIds: readonly string[];
  readonly onOpenSwaps: (ingredientId: string) => void;
  /** The "Trocar" button that opened the sheet, so focus can go back to it on close. */
  readonly swapRef?: (ingredientId: string) => Ref<View> | undefined;
}

const quantityOf = (ingredient: RecipeIngredient) =>
  [ingredient.quantity, ingredient.unit].filter(Boolean).join(' ') || undefined;

export function IngredientsView({
  recipe,
  restrictions,
  restrictedIngredientIds,
  onOpenSwaps,
  swapRef,
}: IngredientsViewProps) {
  const restricted = new Set(restrictedIngredientIds);
  const profile = new Set(restrictions);
  // D1 (#140): "Trocar" only where it can help — the ingredient clashes with the profile (the
  // sheet then says plainly when no safe swap exists) or the catalog has a swap for it.
  const swappable = new Set((recipe.substitutions ?? []).map((item) => item.ingredientId));

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{RECIPE_COPY.ingredientsLabel}</Text>
      <View style={styles.list}>
        {recipe.ingredients.map((ingredient) => {
          const flagged = restricted.has(ingredient.ingredientId);
          const canSwap = flagged || swappable.has(ingredient.ingredientId);
          return (
            <IngredientRow
              key={ingredient.ingredientId}
              name={ingredient.name}
              quantity={quantityOf(ingredient)}
              restricted={flagged}
              restrictedNote={
                flagged
                  ? restrictedIngredientText(
                      ingredient.allergens.filter((code) => profile.has(code)),
                    )
                  : undefined
              }
              trailing={
                canSwap ? (
                  <SwapButton
                    label={RECIPE_COPY.swap}
                    onPress={() => onOpenSwaps(ingredient.ingredientId)}
                    accessibilityLabel={RECIPE_COPY.swapA11y(ingredient.name)}
                    pressableRef={swapRef?.(ingredient.ingredientId)}
                  />
                ) : null
              }
            />
          );
        })}
      </View>

      {recipe.utensils.length > 0 ? (
        <>
          <Text style={styles.label}>{RECIPE_COPY.utensilsLabel}</Text>
          <View style={styles.tools}>
            {recipe.utensils.map((utensil) => (
              <Text key={utensil.id} style={styles.tool}>
                {utensil.name}
              </Text>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm, paddingHorizontal: spacing.md },
  label: {
    ...typography.overline,
    marginTop: spacing.xs,
    letterSpacing: 1.5,
    color: colors.textSecondary,
  },
  list: { gap: spacing.xs + spacing.xxs },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + spacing.xxs },
  tool: {
    ...typography.caption,
    paddingHorizontal: spacing.sm + spacing.xxs,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    overflow: 'hidden',
    color: colors.textSecondary,
    backgroundColor: colors.surface,
    ...fontWeight.semibold,
  },
});
