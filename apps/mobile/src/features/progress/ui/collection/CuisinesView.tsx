import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  elevation,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { CuisineFlag, Icon, ProgressBar } from '../../../../shared/ui';
import type { CuisineCollection, CuisineDish } from '../../domain/progress-model';
import { ChainStrip } from './ChainStrip';
import { COLLECTION_COPY } from './copy';
import { DishTile } from './DishTile';

export interface CuisinesViewProps {
  readonly cuisines: readonly CuisineCollection[];
}

const toggled = (set: ReadonlySet<string>, key: string) => {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
};

/**
 * US14 / RN07: one card per cuisine with its flag; tapping it opens the evolution trails and the
 * other dishes. Cuisines start closed and trails start open (the prototype's open Italiana and
 * closed trail are only a demonstration).
 */
export function CuisinesView({ cuisines }: CuisinesViewProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [closedChains, setClosedChains] = useState<ReadonlySet<string>>(new Set());

  return (
    <View style={styles.list}>
      {cuisines.map((cuisine) => (
        <CuisineCard
          key={cuisine.cuisineId}
          cuisine={cuisine}
          expanded={expanded.has(cuisine.cuisineId)}
          onToggle={() => setExpanded((current) => toggled(current, cuisine.cuisineId))}
          closedChains={closedChains}
          onToggleChain={(rootDishId) => setClosedChains((current) => toggled(current, rootDishId))}
        />
      ))}
    </View>
  );
}

function CuisineCard({
  cuisine,
  expanded,
  onToggle,
  closedChains,
  onToggleChain,
}: {
  cuisine: CuisineCollection;
  expanded: boolean;
  onToggle: () => void;
  closedChains: ReadonlySet<string>;
  onToggleChain: (rootDishId: string) => void;
}) {
  const started = cuisine.completedDishes > 0;
  return (
    <View style={styles.card} testID={`cuisine-${cuisine.cuisineId}`}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={COLLECTION_COPY.cuisineA11y(
          cuisine.name,
          cuisine.completedDishes,
          cuisine.totalDishes,
        )}
        accessibilityState={{ expanded }}
        style={styles.header}
      >
        <View style={styles.titleRow}>
          <CuisineFlag cuisineId={cuisine.cuisineId} />
          {/* Not started yet: the name steps back so the started ones lead the list. */}
          <Text style={[styles.name, !started && styles.idleName]}>{cuisine.name}</Text>
          {cuisine.missingDishes === 0 ? (
            <View style={styles.complete}>
              <Icon name="check" size={14} color={colors.primary} />
              <Text style={[styles.meta, styles.completeText]}>{COLLECTION_COPY.complete}</Text>
            </View>
          ) : (
            <Text style={styles.meta}>{COLLECTION_COPY.missing(cuisine.missingDishes)}</Text>
          )}
          {/* `back` is the only chevron glyph: turned down when closed, up when open. */}
          <View style={expanded ? styles.chevronUp : styles.chevronDown}>
            <Icon name="back" size={16} color={colors.textSecondary} />
          </View>
        </View>
        {/* The button label already says "1 de 3 pratos"; the bar would only repeat it. */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ProgressBar value={cuisine.percent / 100} accessibilityLabel={cuisine.name} />
        </View>
      </Pressable>

      {expanded ? (
        <CuisineDishes
          cuisine={cuisine}
          closedChains={closedChains}
          onToggleChain={onToggleChain}
        />
      ) : null}
    </View>
  );
}

function CuisineDishes({
  cuisine,
  closedChains,
  onToggleChain,
}: {
  cuisine: CuisineCollection;
  closedChains: ReadonlySet<string>;
  onToggleChain: (rootDishId: string) => void;
}) {
  const byId = new Map(cuisine.dishes.map((dish) => [dish.dishId, dish]));
  const inChain = new Set(cuisine.chains.flatMap((chain) => chain.dishIds));
  const others = cuisine.dishes.filter((dish) => !inChain.has(dish.dishId));
  const numbered = cuisine.chains.length > 1;

  return (
    <View style={styles.body}>
      {cuisine.chains.map((chain, index) => {
        const dishes = chain.dishIds.flatMap((id) => byId.get(id) ?? []);
        return (
          <ChainStrip
            key={chain.rootDishId}
            dishes={dishes}
            title={
              numbered ? COLLECTION_COPY.numberedChain(index + 1) : COLLECTION_COPY.singleChain
            }
            baseName={numbered ? (dishes[0]?.name ?? COLLECTION_COPY.mysteryDish) : undefined}
            expanded={!closedChains.has(chain.rootDishId)}
            onToggle={() => onToggleChain(chain.rootDishId)}
          />
        );
      })}
      {others.length > 0 ? <DishGrid dishes={others} labeled={cuisine.chains.length > 0} /> : null}
    </View>
  );
}

function DishGrid({ dishes, labeled }: { dishes: readonly CuisineDish[]; labeled: boolean }) {
  return (
    <View style={styles.others}>
      {labeled ? <Text style={styles.sublabel}>{COLLECTION_COPY.otherDishes}</Text> : null}
      <View style={styles.grid}>
        {dishes.map((dish) => (
          <DishTile key={dish.dishId} dish={dish} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: {
    padding: spacing.md,
    gap: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...elevation.card,
  },
  header: { gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { ...typography.subtitle, color: colors.textPrimary, flex: 1 },
  idleName: { color: colors.textSecondary, ...fontWeight.regular },
  meta: { ...typography.caption, color: colors.textSecondary },
  complete: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  completeText: { color: colors.primary, ...fontWeight.semibold },
  chevronDown: { transform: [{ rotate: '-90deg' }] },
  chevronUp: { transform: [{ rotate: '90deg' }] },
  body: { gap: spacing.md },
  others: { gap: spacing.sm },
  sublabel: { ...typography.overline, color: colors.textSecondary, letterSpacing: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
