import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, spacing, typography } from '../../../../shared/theme';
import {
  Button,
  MOTION_FEEDBACK_MS,
  announce,
  focusAccessibility,
  useReducedMotionSetting,
} from '../../../../shared/ui';
import {
  buildCelebration,
  parseCelebrationParams,
  type CelebrationView,
} from '../../domain/celebration';
import type { ProgressSnapshotSource } from '../../domain/progress-model';
import { BadgesEarnedBlock } from './BadgesEarnedBlock';
import { ConfirmationBlock } from './ConfirmationBlock';
import { CELEBRATION_COPY, buildCelebrationSummary } from './copy';
import { CuisineProgressBlock } from './CuisineProgressBlock';
import { EvolutionUnlockedCard } from './EvolutionUnlockedCard';

export interface CelebrationScreenProps {
  readonly progress: ProgressSnapshotSource;
  /** Raw route params from the Rating screen (#83 contract); parsed here, not in the route. */
  readonly routeParams: CelebrationRouteParams;
  readonly onOpenDish: (dishId: string) => void;
  readonly onOpenCollection: (view: CelebrationView['collectionView']) => void;
  readonly onGoToKitchen: () => void;
}

export interface CelebrationRouteParams {
  readonly dishId: string;
  readonly ratingId?: string;
  /** Comma-separated dish ids; empty when nothing was unlocked. */
  readonly evolutions?: string;
  /** Comma-separated badge ids. */
  readonly badges?: string;
  /** '1' on a repeat preparation. */
  readonly repeat?: string;
}

const EMPTY_SNAPSHOT = {
  catalog: { dishes: [], cuisines: [], badgeDefinitions: [] },
  ratings: [],
  unlocks: [],
  lastSyncAt: null,
} as const;

const RISE_DURATION_MS = Math.min(400, MOTION_FEEDBACK_MS);

/**
 * Celebration after a rating (§9, #84, UX-02E #141): celebrating pot, staggered progress/reward
 * cards, one-sentence screen reader announcement on open, and two clean exits (Collection and
 * Kitchen).
 */
export function CelebrationScreen({
  progress,
  routeParams,
  onOpenDish,
  onOpenCollection,
  onGoToKitchen,
}: CelebrationScreenProps) {
  const { dishId, ratingId, evolutions, badges, repeat } = routeParams;
  // Keyed on the primitive values so the snapshot is read once, not on every parent re-render.
  const params = useMemo(
    () => parseCelebrationParams({ dishId, ratingId, evolutions, badges, repeat }),
    [dishId, ratingId, evolutions, badges, repeat],
  );
  // Null while reading: the local read is instant, so a blank frame beats a skeleton flash.
  const [view, setView] = useState<CelebrationView | null>(null);
  const titleRef = useRef<Text>(null);
  const announced = useRef(false);

  useEffect(() => {
    let active = true;
    announced.current = false;
    progress
      .load()
      .then((snapshot) => buildCelebration(snapshot, params))
      .catch(() => buildCelebration(EMPTY_SNAPSHOT, params))
      .then((next) => {
        if (active) setView(next);
      });
    return () => {
      active = false;
    };
  }, [progress, params]);

  useEffect(() => {
    if (!view || announced.current) return;
    announced.current = true;
    announce(buildCelebrationSummary(view));
    return focusAccessibility(titleRef);
  }, [view]);

  if (!view) return <SafeAreaView style={styles.screen} />;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <ConfirmationBlock
          dishName={view.dishName}
          stars={view.stars}
          isRepeat={view.isRepeat}
          titleRef={titleRef}
        />
        {/* Block E (RN06): only once there is more than one preparation to speak of. */}
        {view.isRepeat && view.repeatCount > 1 ? (
          <Text style={styles.repeat}>{CELEBRATION_COPY.repeatCount(view.repeatCount)}</Text>
        ) : null}
        {view.cuisine ? (
          <StaggeredBlock delayMs={500}>
            <CuisineProgressBlock cuisine={view.cuisine} />
          </StaggeredBlock>
        ) : null}
        {view.evolutions.map((evolution, index) => (
          <StaggeredBlock key={evolution.dishId} delayMs={750 + index * 120}>
            <EvolutionUnlockedCard
              dishId={evolution.dishId}
              name={evolution.name}
              level={evolution.level}
              onOpen={onOpenDish}
            />
          </StaggeredBlock>
        ))}
        {view.badges.length > 0 ? (
          <StaggeredBlock delayMs={1000}>
            <BadgesEarnedBlock badges={view.badges} />
          </StaggeredBlock>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label={CELEBRATION_COPY.seeCollection}
          size="lg"
          onPress={() => onOpenCollection(view.collectionView)}
        />
        <Button
          label={CELEBRATION_COPY.backToKitchen}
          variant="secondary"
          size="lg"
          onPress={onGoToKitchen}
        />
      </View>
    </SafeAreaView>
  );
}

/** Rises gently into place; stays immediately visible when "reduce motion" is active. */
function StaggeredBlock({
  delayMs,
  children,
}: {
  readonly delayMs: number;
  readonly children: ReactNode;
}) {
  const reduced = useReducedMotionSetting();
  const animate = reduced === false;
  const progress = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animate) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(delayMs),
      Animated.timing(progress, {
        toValue: 1,
        duration: RISE_DURATION_MS,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [animate, delayMs, progress]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [10, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    gap: spacing.sm + spacing.xs,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  repeat: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
});
