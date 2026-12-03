import { type Ref, useEffect, useState } from 'react';
import {
  type AccessibilityActionEvent,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../shared/theme';
import {
  AllergenSeal,
  DishThumb,
  Icon,
  cuisineOrigin,
  sealAccessibilityLabel,
} from '../../../shared/ui';
import type { SuggestionCardData } from '../domain/suggestion-round';
import { DIFFICULTY_LABELS, DISCOVER_COPY, hintText } from './copy';
import { CuriosityHintBadge, CuriosityHintBubble } from './CuriosityHintBadge';
import { SWIPE_DECIDE_DX, type SwipeDecision } from './swipe';
import type { DeckMotion } from './useDeckMotion';

// Catalog photos are curated at 4:3 (ADR-012); the frame keeps that ratio so nothing is cropped
// on a normal font. When the text grows (200%) and the card would not fit, the photo gives way
// first, down to 120 dp (04-descobrir.html), so no text is cut.
const PHOTO_RATIO = 3 / 4;
const PHOTO_MIN_HEIGHT = 120;
const FLAG_WIDTH = 22;
const FLAG_HEIGHT = 15;
const STAMP_TILT = '10deg';

export interface SuggestionCardProps {
  readonly card: SuggestionCardData;
  /** Resolves the downloaded photo; null keeps the vector placeholder (no photo or no network). */
  readonly loadPhoto: (photoHash: string) => Promise<string | null>;
  readonly onOpen: (dishId: string) => void;
  /** Screen reader actions, the alternative to the swipe (WCAG 2.5.7). */
  readonly onDecide: (decision: SwipeDecision) => void;
  readonly motion: DeckMotion;
  readonly hintOpen: boolean;
  readonly onOpenHint: () => void;
  /** The card itself, so the screen can put the reader on the next card after a decision. */
  readonly cardRef?: Ref<View>;
  /** Height the deck has for the whole card; the photo shrinks to keep the card inside it. */
  readonly maxHeight?: number;
}

/** The whole card as one sentence: "Moqueca, Brasileira, 40 minutos, média, Alérgenos: …". */
export function cardSentence(card: SuggestionCardData): string {
  return [
    card.name,
    card.cuisineName,
    DISCOVER_COPY.minutesSpoken(card.prepTimeMinutes),
    DIFFICULTY_LABELS[card.difficulty].toLowerCase(),
    sealAccessibilityLabel(card.allergenState),
    card.hint ? hintText(card.hint).toLowerCase() : null,
  ]
    .filter(Boolean)
    .join(', ');
}

const ACTIONS = [
  { name: 'approve', label: DISCOVER_COPY.approve },
  { name: 'discard', label: DISCOVER_COPY.discardAction },
  { name: 'activate', label: DISCOVER_COPY.openRecipe },
] as const;

export function SuggestionCard({
  card,
  loadPhoto,
  onOpen,
  onDecide,
  motion,
  hintOpen,
  onOpenHint,
  cardRef,
  maxHeight,
}: SuggestionCardProps) {
  const photoUri = usePhoto(card.photoHash, loadPhoto);
  const [metaHeight, setMetaHeight] = useState(0);
  const [width, setWidth] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(0);
  const fullPhoto = width * PHOTO_RATIO;
  const photoHeight =
    width === 0
      ? undefined
      : maxHeight
        ? Math.max(PHOTO_MIN_HEIGHT, Math.min(fullPhoto, maxHeight - bodyHeight))
        : fullPhoto;
  const open = () => onOpen(card.dishId);
  const Flag = cuisineOrigin(card.cuisineId).flag;

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const action = event.nativeEvent.actionName;
    if (action === 'approve' || action === 'discard') onDecide(action);
    else if (action === 'activate') open();
  };

  return (
    <Animated.View
      ref={cardRef}
      {...motion.panHandlers}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[
        styles.card,
        {
          opacity: motion.opacity,
          transform: [
            { translateX: motion.translateX },
            { translateY: motion.y },
            { rotate: motion.rotate },
            { scale: motion.scale },
          ],
        },
      ]}
      // One item for screen readers (1.3.1, 4.1.2); photo, flag and stamps are decoration.
      accessible
      accessibilityLabel={cardSentence(card)}
      accessibilityActions={ACTIONS}
      onAccessibilityAction={onAccessibilityAction}
      testID={`suggestion-card-${card.suggestionId}`}
    >
      <Pressable
        onPress={open}
        // Until the card is measured, the 4:3 ratio alone sizes the frame.
        style={[styles.photo, photoHeight ? { height: photoHeight } : styles.photoRatio]}
        accessibilityLabel={DISCOVER_COPY.openRecipeOf(card.name)}
        importantForAccessibility="no"
        testID="suggestion-photo"
      >
        <DishThumb variant="fill" image={photoUri ? { uri: photoUri } : undefined} />
        <Stamp
          label={DISCOVER_COPY.stampApprove}
          tone="approve"
          opacity={motion.dragX.interpolate({
            inputRange: [0, SWIPE_DECIDE_DX],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          })}
        />
        <Stamp
          label={DISCOVER_COPY.stampDiscard}
          tone="discard"
          opacity={motion.dragX.interpolate({
            inputRange: [-SWIPE_DECIDE_DX, 0],
            outputRange: [1, 0],
            extrapolate: 'clamp',
          })}
        />
        {/* Fades out during drag so it never collides with the discard stamp at 200% font (UX-07). */}
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          testID="suggestion-open-pill"
          style={[
            styles.openPill,
            {
              opacity: motion.dragX.interpolate({
                inputRange: [-SWIPE_DECIDE_DX / 2, 0, SWIPE_DECIDE_DX / 2],
                outputRange: [0, 1, 0],
                extrapolate: 'clamp',
              }),
            },
          ]}
        >
          <Text style={styles.openPillText}>{DISCOVER_COPY.openRecipe}</Text>
          <Icon name="chevron-right" size={16} color={colors.primary} />
        </Animated.View>
      </Pressable>

      <View
        style={styles.body}
        onLayout={(event) => setBodyHeight(event.nativeEvent.layout.height)}
      >
        {/* Below the photo, never on it: the seal must not depend on image contrast (§5). */}
        <View style={styles.topRow}>
          <AllergenSeal state={card.allergenState} bare />
          <View style={styles.timing}>
            <Icon name="clock" size={16} color={colors.textSecondary} />
            <Text style={styles.metaText}>{DISCOVER_COPY.minutes(card.prepTimeMinutes)}</Text>
            <Text style={styles.metaText}>·</Text>
            <Text style={styles.metaText}>{DIFFICULTY_LABELS[card.difficulty]}</Text>
          </View>
        </View>

        <Pressable onPress={open} importantForAccessibility="no">
          <Text style={styles.name} numberOfLines={3}>
            {card.name}
          </Text>
        </Pressable>

        <View
          style={styles.meta}
          onLayout={(event) => setMetaHeight(event.nativeEvent.layout.height)}
        >
          {card.cuisineName ? (
            <>
              <View style={styles.flag}>
                <Flag width={FLAG_WIDTH} height={FLAG_HEIGHT} preserveAspectRatio="none" />
              </View>
              <Text style={styles.metaText}>{card.cuisineName}</Text>
            </>
          ) : null}
          {card.hint ? (
            <View style={styles.badgeSlot}>
              <CuriosityHintBadge
                // A new card replays the arrival pulse.
                key={card.suggestionId}
                hint={card.hint}
                onOpen={onOpenHint}
              />
            </View>
          ) : null}
        </View>

        {card.hint && hintOpen ? (
          // Just above the flag row, right-aligned with the badge; sized by the card, not by the
          // 30 dp badge, so a large font wraps it instead of squeezing it.
          <View
            pointerEvents="none"
            style={[styles.bubbleSlot, { bottom: metaHeight + spacing.md + spacing.xs }]}
          >
            <CuriosityHintBubble hint={card.hint} />
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

function Stamp({
  label,
  tone,
  opacity,
}: {
  readonly label: string;
  readonly tone: SwipeDecision;
  readonly opacity: Animated.AnimatedInterpolation<number>;
}) {
  const approve = tone === 'approve';
  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.stamp, approve ? styles.stampApprove : styles.stampDiscard, { opacity }]}
    >
      <Text style={[styles.stampText, { color: approve ? colors.primary : colors.successUnlock }]}>
        {label}
      </Text>
    </Animated.View>
  );
}

function usePhoto(
  photoHash: string | null,
  loadPhoto: (photoHash: string) => Promise<string | null>,
): string | null {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    setUri(null);
    if (!photoHash) return;
    let active = true;
    loadPhoto(photoHash)
      .then((found) => active && setUri(found))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [photoHash, loadPhoto]);

  return uri;
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  photo: {
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  photoRatio: { aspectRatio: 1 / PHOTO_RATIO },
  body: { gap: spacing.sm, padding: spacing.md },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    rowGap: spacing.xs,
  },
  timing: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { ...typography.title, color: colors.textPrimary },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  metaText: { ...typography.caption, ...fontWeight.bold, color: colors.textSecondary },
  flag: { width: FLAG_WIDTH, height: FLAG_HEIGHT, overflow: 'hidden' },
  badgeSlot: { marginLeft: 'auto' },
  bubbleSlot: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    alignItems: 'flex-end',
  },
  stamp: {
    position: 'absolute',
    top: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: borderWidth.regular,
    backgroundColor: colors.surface,
  },
  stampApprove: {
    left: spacing.md,
    borderColor: colors.primary,
    transform: [{ rotate: `-${STAMP_TILT}` }],
  },
  // The prototype's burnt orange: a "not now", not an error, so not `danger`.
  stampDiscard: {
    right: spacing.md,
    borderColor: colors.successUnlock,
    transform: [{ rotate: STAMP_TILT }],
  },
  stampText: { ...typography.button, ...fontWeight.bold, letterSpacing: 1 },
  openPill: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    maxWidth: '90%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.surface,
  },
  openPillText: {
    ...typography.caption,
    ...fontWeight.bold,
    color: colors.primary,
    flexShrink: 1,
  },
});
