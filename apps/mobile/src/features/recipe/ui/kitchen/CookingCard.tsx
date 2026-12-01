import { type RefObject, useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import {
  AllergenSeal,
  Button,
  DishThumb,
  FAIL_CLOSED_TITLE,
  FailClosedNotice,
  ProgressBar,
} from '../../../../shared/ui';
import type { CookingDish } from '../../domain';
import { KITCHEN_COPY } from './copy';
import { DishSteam } from './DishSteam';

export interface CookingCardProps {
  readonly dish: CookingDish;
  readonly onResume: (dishId: string) => void;
  readonly onFinish: (dishId: string) => void;
  /** Opens the seal's sheet; the ref lets the sheet hand focus back to the seal. */
  readonly onSealPress: (dish: CookingDish, seal: RefObject<unknown>) => void;
}

const BAR_THICKNESS = 8;
/** From this system font scale the two actions no longer fit side by side (200% check). */
export const STACK_ACTIONS_FONT_SCALE = 1.5;

export function CookingCard({ dish, onResume, onFinish, onSealPress }: CookingCardProps) {
  const seal = useRef<View>(null);
  // Large system fonts: "Concluir" and "Continuar" stack instead of truncating side by side.
  const stacked = useWindowDimensions().fontScale >= STACK_ACTIONS_FONT_SCALE;
  // Saved step is 0-based; people count from 1.
  const step = Math.min(dish.currentStep + 1, dish.stepCount);
  // One item for screen readers; the fail-closed title rides along so it is never missed (A06).
  const label =
    KITCHEN_COPY.cookingA11y(dish.name, step, dish.stepCount) +
    (dish.alert ? `. ${FAIL_CLOSED_TITLE}` : '');

  return (
    <View style={styles.card} testID={`cooking-card-${dish.dishId}`}>
      <View style={styles.row}>
        <View
          style={styles.thumb}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <DishThumb image={dish.photoUri ? { uri: dish.photoUri } : undefined} />
          <DishSteam />
        </View>
        <View style={styles.info}>
          <View accessible accessibilityLabel={label} style={styles.dish}>
            <Text style={styles.name}>{dish.name}</Text>
            <Text style={styles.step}>{KITCHEN_COPY.step(step, dish.stepCount)}</Text>
            {/* Already in the card label; Android could otherwise focus the bar on its own. */}
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <ProgressBar
                value={dish.stepCount > 0 ? step / dish.stepCount : 0}
                accessibilityLabel={KITCHEN_COPY.step(step, dish.stepCount)}
                thickness={BAR_THICKNESS}
              />
            </View>
          </View>
          <AllergenSeal
            state={dish.allergenState}
            pressableRef={seal}
            onPress={() => onSealPress(dish, seal)}
          />
        </View>
      </View>

      {/* Already read as the end of the card label above. */}
      {dish.alert ? (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <FailClosedNotice />
        </View>
      ) : null}

      <View
        style={stacked ? styles.stacked : styles.actions}
        testID={`cooking-actions-${dish.dishId}`}
      >
        <View style={!stacked && styles.half}>
          <Button
            label={KITCHEN_COPY.finish}
            accessibilityLabel={KITCHEN_COPY.withDish(KITCHEN_COPY.finish, dish.name)}
            variant="secondary"
            size="sm"
            onPress={() => onFinish(dish.dishId)}
          />
        </View>
        <View style={!stacked && styles.half}>
          <Button
            label={KITCHEN_COPY.resume}
            accessibilityLabel={KITCHEN_COPY.withDish(KITCHEN_COPY.resume, dish.name)}
            size="sm"
            onPress={() => onResume(dish.dishId)}
          />
        </View>
      </View>
    </View>
  );
}

const CARD_GAP = spacing.sm + spacing.xs;

export const cardStyles = StyleSheet.create({
  card: {
    gap: CARD_GAP,
    padding: CARD_GAP,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: CARD_GAP },
  info: { flex: 1, gap: spacing.xs },
  // No numberOfLines: at 200% font the name wraps as far as it needs.
  name: { ...typography.subtitle, ...fontWeight.bold, color: colors.textPrimary },
});

const styles = StyleSheet.create({
  ...cardStyles,
  // Top-aligned: react-native-svg (new architecture) draws the steam shifted by the box's offset
  // when the thumbnail is centered in a row taller than itself (200% font).
  thumb: { alignSelf: 'flex-start' },
  dish: { gap: spacing.xs },
  step: { ...typography.caption, ...fontWeight.bold, color: colors.primary },
  actions: { flexDirection: 'row', gap: spacing.sm },
  stacked: { gap: spacing.sm },
  half: { flex: 1 },
});
