import { type Ref, useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  AllergenScopeBanner,
  AllergenSeal,
  DishThumb,
  Icon,
  colors,
  cuisineOrigin,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../shared';
import type { Recipe, RecipeSafety } from '../domain';
import { DIFFICULTY_LABELS, RECIPE_COPY } from './copy';

export interface RecipeHeaderProps {
  readonly recipe: Recipe;
  readonly safety: RecipeSafety;
  readonly cuisineName: string | null;
  /** Local photo; null draws the vector placeholder (not downloaded or photo skipped). */
  readonly photoUri: string | null;
  readonly onSealPress: () => void;
  /** The seal, so its sheet can give the screen reader focus back to it on close. */
  readonly sealRef?: Ref<View>;
  /** The dish name heading, focused on arrival (WCAG 2.4.2). Unused in compact mode. */
  readonly titleRef?: Ref<Text>;
  /** Step-by-step mode: seal and timing only; the dish name moves to the top bar (§7.3). */
  readonly compact?: boolean;
}

// ADR-012 recommends 4:3 or 16:9 and never crops on the server. The frame takes the photo's own
// ratio inside that range, so curated photos show whole; only off-standard ones (square,
// portrait) are cropped, and less than in a fixed frame.
const WIDEST = 16 / 9;
const TALLEST = 4 / 3;

/** Width / height of the frame for a photo of that size. */
export function photoFrameRatio(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return WIDEST;
  return Math.min(WIDEST, Math.max(TALLEST, width / height));
}

/** The photo's ratio once its local file is read; 16:9 until then (and for the placeholder). */
function usePhotoRatio(uri: string | null): number {
  const [ratio, setRatio] = useState(WIDEST);
  useEffect(() => {
    setRatio(WIDEST);
    if (!uri) return;
    let active = true;
    Image.getSize(
      uri,
      (width, height) => active && setRatio(photoFrameRatio(width, height)),
      // An unreadable file keeps the default frame; DishThumb still draws what it can.
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [uri]);
  return ratio;
}

const FLAG_WIDTH = 22;
const FLAG_HEIGHT = 15;

function TopRow({ recipe, safety, onSealPress, sealRef }: RecipeHeaderProps) {
  const minutes = RECIPE_COPY.minutes(recipe.prepTimeMinutes);
  const difficulty = DIFFICULTY_LABELS[recipe.difficulty];
  return (
    <View style={styles.topRow}>
      {/* Tinted pill + "i": it opens the explanation, so it has to look tappable (#140). */}
      <AllergenSeal
        state={safety.allergenState}
        showInfo
        onPress={onSealPress}
        pressableRef={sealRef}
      />
      <View
        style={styles.timing}
        accessible
        accessibilityLabel={`${RECIPE_COPY.minutesA11y(recipe.prepTimeMinutes)}, ${difficulty}`}
      >
        <Icon name="clock" size={16} color={colors.textSecondary} />
        <Text style={styles.timingText}>{`${minutes} · ${difficulty}`}</Text>
      </View>
    </View>
  );
}

export function RecipeHeader(props: RecipeHeaderProps) {
  const { recipe, safety, cuisineName, photoUri, titleRef, compact = false } = props;
  // Before the compact return: the hook must run on both tabs (rules of hooks).
  const photoRatio = usePhotoRatio(photoUri);

  if (compact) {
    return (
      <View style={styles.block} testID="recipe-header-compact">
        <TopRow {...props} />
        {safety.hasRestrictions ? <AllergenScopeBanner size="compact" /> : null}
      </View>
    );
  }

  const Flag = cuisineOrigin(recipe.cuisineId).flag;
  const source = RECIPE_COPY.source(recipe.sourceName);
  return (
    <View style={styles.block} testID="recipe-header">
      {/* The photo is decorative here: the dish name is the heading right below (ADR-012). */}
      <View style={[styles.photo, { aspectRatio: photoRatio }]} testID="recipe-photo">
        <DishThumb variant="fill" image={photoUri ? { uri: photoUri } : undefined} />
        {/* RN17: the source is always credited, with a link to the original. */}
        <Pressable
          style={styles.source}
          onPress={() => void Linking.openURL(recipe.sourceUrl).catch(() => undefined)}
          accessibilityRole="link"
          accessibilityLabel={source}
          accessibilityHint={RECIPE_COPY.sourceHint}
        >
          <Text style={styles.sourceText}>{source}</Text>
        </Pressable>
      </View>
      <TopRow {...props} />
      <Text ref={titleRef} accessibilityRole="header" style={styles.dish}>
        {recipe.name}
      </Text>
      {cuisineName ? (
        <View style={styles.cuisine}>
          <View
            style={styles.flag}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Flag width={FLAG_WIDTH} height={FLAG_HEIGHT} preserveAspectRatio="none" />
          </View>
          <Text style={styles.cuisineText}>{cuisineName}</Text>
        </View>
      ) : null}
      {safety.hasRestrictions ? <AllergenScopeBanner size="compact" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm, paddingHorizontal: spacing.md },
  photo: {
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.xs,
  },
  source: {
    position: 'absolute',
    left: spacing.sm + spacing.xxs,
    right: spacing.sm + spacing.xxs,
    bottom: spacing.sm,
    flexDirection: 'row',
  },
  sourceText: {
    ...typography.caption,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.sm,
    overflow: 'hidden',
    color: colors.textSecondary,
    backgroundColor: colors.surface,
    ...fontWeight.semibold,
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  timing: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  timingText: { ...typography.caption, color: colors.textSecondary, ...fontWeight.semibold },
  dish: { ...typography.dishTitle, color: colors.textPrimary },
  cuisine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flag: { width: FLAG_WIDTH, height: FLAG_HEIGHT },
  cuisineText: { ...typography.caption, color: colors.textSecondary, ...fontWeight.semibold },
});
