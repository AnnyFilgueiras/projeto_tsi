import { StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { DishThumb } from '../../../../shared/ui';
import type { CuisineDish } from '../../domain/progress-model';
import { COLLECTION_COPY } from './copy';
import { StarsRow } from './StarsRow';

/** Same as DishThumb's `thumb` variant, so the dashed frame and the mystery box line up. */
export const TILE_SIZE = 72;
const TILE_STAR_SIZE = 11;

/**
 * One dish of a cuisine (UX-02F): done = photo + stars, pending = photo inside a dashed frame
 * with the name greyed, mystery = "?" without name or photo (#86). Tiles do not navigate:
 * opening a recipe that was never downloaded belongs to the Kitchen flow.
 */
export function DishTile({ dish, level }: { dish: CuisineDish; level?: number }) {
  const done = dish.completed && dish.stars !== null;
  const label =
    dish.name === null
      ? COLLECTION_COPY.mysteryDishA11y
      : done
        ? COLLECTION_COPY.dishDoneA11y(dish.name, dish.stars ?? 0)
        : COLLECTION_COPY.dishPendingA11y(dish.name);

  return (
    <View
      style={styles.tile}
      accessible
      accessibilityLabel={level === undefined ? label : `${COLLECTION_COPY.level(level)}, ${label}`}
      testID={`dish-tile-${dish.dishId}`}
    >
      {dish.name === null ? (
        <View style={styles.mystery}>
          <Text style={styles.mysteryMark}>?</Text>
        </View>
      ) : (
        <View>
          <DishThumb image={dish.photoUri ? { uri: dish.photoUri } : undefined} />
          {done ? null : <View pointerEvents="none" style={styles.pendingFrame} />}
        </View>
      )}
      {level !== undefined ? (
        <Text style={styles.level}>{COLLECTION_COPY.level(level)}</Text>
      ) : null}
      <Text style={[styles.name, !done && styles.pendingName]}>
        {dish.name ?? COLLECTION_COPY.mysteryDish}
      </Text>
      {done ? <StarsRow stars={dish.stars ?? 0} size={TILE_STAR_SIZE} hidden /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: TILE_SIZE, gap: spacing.xxs },
  mystery: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  mysteryMark: { ...typography.title, color: colors.textSecondary },
  // Dashed outline over the photo in its normal colors: "not cooked yet" without hiding the food.
  pendingFrame: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.sm,
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: colors.control,
  },
  level: { ...typography.overline, color: colors.primary, marginTop: spacing.xxs },
  name: { ...typography.overline, ...fontWeight.semibold, color: colors.textPrimary },
  pendingName: { color: colors.textSecondary, ...fontWeight.regular },
});
