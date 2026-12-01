import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, spacing, typography } from '../../../../shared/theme';
import {
  POT_COPY,
  PotStateView,
  SegmentedControl,
  focusAccessibility,
  usePotFlow,
  useReducedMotion,
} from '../../../../shared/ui';
import type {
  EarnedBadge,
  HistoryEntry,
  ProgressModel,
  ProgressModelSource,
} from '../../domain/progress-model';
import { BadgesView } from './BadgesView';
import { CollectionSkeleton } from './CollectionSkeleton';
import type { CollectionView } from './collection-view';
import { COLLECTION_COPY } from './copy';
import { CuisinesView } from './CuisinesView';
import { EvolutionsView } from './EvolutionsView';
import { HistoryEntrySheet } from './HistoryEntrySheet';
import { HistoryView } from './HistoryView';
import { MedalSheet } from './MedalSheet';

export interface CollectionScreenProps {
  /** Offline read model only (RNF09): the tab never touches the network. */
  readonly progress: ProgressModelSource;
  /** Changes every time the tab gains focus, so a rating made elsewhere shows up on return. */
  readonly refreshKey: number;
  /** Owned by the route (`?view=`), so the Celebration can open a sub-view directly. */
  readonly view: CollectionView;
  readonly onChangeView: (view: CollectionView) => void;
  readonly onOpenRecipe: (dishId: string) => void;
  readonly onGoToDiscover: () => void;
  readonly onGoToKitchen: () => void;
}

type LoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly model: ProgressModel }
  | { readonly kind: 'failed' };

interface Opened<T> {
  readonly item: T;
  readonly returnFocusTo: RefObject<unknown>;
}

// No counters on the segments: RN12 forbids anything that reads as a backlog.
const SEGMENTS = [
  { key: 'cuisines', label: COLLECTION_COPY.cuisinesSegment },
  { key: 'evolutions', label: COLLECTION_COPY.evolutionsSegment },
  { key: 'badges', label: COLLECTION_COPY.badgesSegment },
  { key: 'history', label: COLLECTION_COPY.historySegment },
] as const;

export function CollectionScreen({
  progress,
  refreshKey,
  view,
  onChangeView,
  onOpenRecipe,
  onGoToDiscover,
  onGoToKitchen,
}: CollectionScreenProps) {
  const reduced = useReducedMotion();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [openEntry, setOpenEntry] = useState<Opened<HistoryEntry> | null>(null);
  const [openBadge, setOpenBadge] = useState<Opened<EarnedBadge> | null>(null);
  // "Tentar novamente" first swaps the burnt pot for a fresh one (PANELA.md §5), as in the Kitchen.
  const [swapping, setSwapping] = useState(false);
  const pot = usePotFlow(swapping ? 'busy' : state.kind === 'failed' ? 'failed' : 'idle');
  // Mount and focus both trigger a read; only the latest may update the screen.
  const latestLoad = useRef(0);
  const titleRef = useRef<Text>(null);

  const load = useCallback(async () => {
    const request = ++latestLoad.current;
    let next: LoadState;
    try {
      next = { kind: 'ready', model: await progress.loadProgress() };
    } catch {
      // A local read failure must not leave the skeleton on screen forever (§1.5).
      next = { kind: 'failed' };
    }
    if (request === latestLoad.current) setState(next);
  }, [progress]);

  // Refocusing keeps the current content while it is re-read instead of flashing the skeleton.
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Entering the tab puts the screen reader on the title, read as a header (WCAG 2.4.2).
  useEffect(() => focusAccessibility(titleRef), [refreshKey]);

  // The swap is over once the pot leaves it: show whatever the reload brought meanwhile.
  useEffect(() => {
    if (swapping && pot.state !== 'swap') setSwapping(false);
  }, [swapping, pot.state]);

  const retry = () => {
    if (!reduced) {
      setSwapping(true);
      pot.retry();
    }
    setState({ kind: 'loading' });
    void load();
  };

  const model = !swapping && state.kind === 'ready' ? state.model : null;
  // A rating is what starts a collection; a record of a dish that left the catalog still counts.
  const isEmpty = model !== null && model.history.length === 0;
  const failed = !swapping && state.kind === 'failed';
  // RN04: badge criteria stay visible even before the first dish.
  const showEmpty = isEmpty && view !== 'badges';
  const fullState = swapping || failed || showEmpty;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.overline}>{COLLECTION_COPY.overline}</Text>
        <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
          {COLLECTION_COPY.title}
        </Text>
        {/* Zeros are noise: the summary only appears once there is something to sum up. */}
        {model && !isEmpty ? (
          <Text
            style={styles.summary}
            accessibilityLabel={COLLECTION_COPY.summaryA11y(
              model.summary.completedDishes,
              model.summary.cuisinesStarted,
            )}
          >
            <Text style={styles.summaryNumber}>{model.summary.completedDishes}</Text>
            {COLLECTION_COPY.summaryDishes(model.summary.completedDishes)}
            <Text style={styles.summaryNumber}>{model.summary.cuisinesStarted}</Text>
            {COLLECTION_COPY.summaryCuisines(model.summary.cuisinesStarted)}
          </Text>
        ) : null}
        {/* Fixed above the list so a long history or badge list never hides the sub-views. */}
        {swapping || failed ? null : (
          <SegmentedControl
            options={SEGMENTS}
            selectedKey={view}
            onChange={(key) => onChangeView(key as CollectionView)}
            accessibilityLabel={COLLECTION_COPY.segments}
          />
        )}
      </View>

      {/* Keyed by view: each sub-view opens at its top, not at the previous one's offset. */}
      <ScrollView
        key={view}
        contentContainerStyle={[styles.content, fullState && styles.fill]}
        keyboardShouldPersistTaps="handled"
      >
        {swapping ? (
          <PotStateView
            pot={pot.state}
            overline={COLLECTION_COPY.swapOverline}
            title={COLLECTION_COPY.swapTitle}
            message={COLLECTION_COPY.swapMessage}
            actionLabel={COLLECTION_COPY.retry}
            busyLabel={COLLECTION_COPY.swapBusy}
            onAction={retry}
          />
        ) : null}

        {!swapping && state.kind === 'loading' ? <CollectionSkeleton /> : null}

        {failed ? (
          <PotStateView
            pot="burnt"
            alert
            overline={POT_COPY.burntOverline}
            title={COLLECTION_COPY.failedTitle}
            message={COLLECTION_COPY.failedMessage}
            actionLabel={COLLECTION_COPY.retry}
            onAction={retry}
          />
        ) : null}

        {showEmpty ? (
          <PotStateView
            pot="forgotten"
            overline={COLLECTION_COPY.emptyOverline}
            title={COLLECTION_COPY.emptyTitle}
            message=""
            actionLabel={COLLECTION_COPY.goToDiscover}
            onAction={onGoToDiscover}
            secondaryActionLabel={COLLECTION_COPY.goToKitchen}
            onSecondaryAction={onGoToKitchen}
          />
        ) : null}

        {model && !showEmpty ? (
          <>
            {view === 'cuisines' ? <CuisinesView cuisines={model.cuisines} /> : null}
            {view === 'evolutions' ? (
              <EvolutionsView chains={model.evolutionChains} onOpenRecipe={onOpenRecipe} />
            ) : null}
            {view === 'badges' ? (
              <BadgesView
                badges={model.badges}
                onOpenBadge={(item, returnFocusTo) => setOpenBadge({ item, returnFocusTo })}
              />
            ) : null}
            {view === 'history' ? (
              <HistoryView
                history={model.history}
                onOpenEntry={(item, returnFocusTo) => setOpenEntry({ item, returnFocusTo })}
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <HistoryEntrySheet
        entry={openEntry?.item ?? null}
        returnFocusTo={openEntry?.returnFocusTo}
        onClose={() => setOpenEntry(null)}
        onOpenRecipe={onOpenRecipe}
      />
      <MedalSheet
        badge={openBadge?.item ?? null}
        returnFocusTo={openBadge?.returnFocusTo}
        onClose={() => setOpenBadge(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  title: { ...typography.title, color: colors.textPrimary },
  summary: { ...typography.caption, color: colors.textSecondary, paddingBottom: spacing.xs },
  summaryNumber: { ...fontWeight.bold, color: colors.textPrimary },
  content: { gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  fill: { flexGrow: 1 },
});
