import type { AllergenState } from '@panelada/allergen-rules/rules';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../../../shared/theme';
import {
  MOTION_FEEDBACK_MS,
  POT_COPY,
  Pot,
  PotStateView,
  SegmentedControl,
  announce,
  focusAccessibility,
  usePotFlow,
  useReducedMotion,
} from '../../../../shared/ui';
import type { CookingDish, KitchenView, RecipeFeature } from '../../domain';
import { AllergenStateSheet } from '../AllergenStateSheet';
import { ATTEMPT_MESSAGE, CandidateCard, type CookAttempt } from './CandidateCard';
import { CookingCard } from './CookingCard';
import { KITCHEN_COPY } from './copy';
import { type Flight, type FlightRect, FlyingCard } from './FlyingCard';
import { KitchenSkeleton } from './KitchenSkeleton';

export interface KitchenScreenProps {
  readonly kitchen: Pick<RecipeFeature, 'loadKitchen' | 'startCooking'>;
  /**
   * Changes every time the tab gains focus (the route owns navigation): the lists are re-read so
   * a dish approved in Discover or started in the recipe shows up without a restart.
   */
  readonly refreshKey: number;
  readonly onOpenRecipe: (dishId: string) => void;
  readonly onFinish: (dishId: string) => void;
  readonly onGoToDiscover: () => void;
  /**
   * Optional slot between the title and the segmented control, injected by the route so `recipe`
   * never imports `routine` (A1, A8). Receives `kitchenEmpty` so the route can hide an empty
   * plan invite over the empty-kitchen state while still showing any saved plan offline.
   */
  readonly renderPlanSection?: (context: { readonly kitchenEmpty: boolean }) => ReactNode;
}

type Segment = 'cooking' | 'candidates';

type ViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly kitchen: KitchenView }
  | { readonly kind: 'failed' };

interface SealSheet {
  readonly state: AllergenState;
  readonly alert: CookingDish['alert'];
  readonly returnFocusTo: RefObject<unknown>;
}

const SEGMENTS = [
  { key: 'cooking', label: KITCHEN_COPY.cookingSegment },
  { key: 'candidates', label: KITCHEN_COPY.candidatesSegment },
] as const;

const PULSE_SCALE = 1.04;
const PULSE_UP_MS = MOTION_FEEDBACK_MS * 0.4;
/** A view that cannot be measured (off screen, unmounted) must not hold the recipe back. */
const MEASURE_TIMEOUT_MS = 150;

type Measurable = Pick<View, 'measureInWindow'>;

function measure(node: Measurable | null | undefined): Promise<FlightRect | null> {
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);
    node.measureInWindow((x, y, width, height) => {
      clearTimeout(timer);
      resolve(width > 0 ? { x, y, width, height } : null);
    });
  });
}

export function KitchenScreen({
  kitchen,
  refreshKey,
  onOpenRecipe,
  onFinish,
  onGoToDiscover,
  renderPlanSection,
}: KitchenScreenProps) {
  const reduced = useReducedMotion();
  const [view, setView] = useState<ViewState>({ kind: 'loading' });
  // null = not chosen yet: open on what is cooking, else on the candidates.
  const [segment, setSegment] = useState<Segment | null>(null);
  const [attempts, setAttempts] = useState<Readonly<Record<string, CookAttempt>>>({});
  const [sheet, setSheet] = useState<SealSheet | null>(null);
  const [flight, setFlight] = useState<(Flight & { readonly dishId: string }) | null>(null);
  const [launchingDishId, setLaunchingDishId] = useState<string | null>(null);
  // "Tentar novamente" first swaps the burnt pot for a fresh one (PANELA.md §5).
  const [swapping, setSwapping] = useState(false);
  const pot = usePotFlow(swapping ? 'busy' : view.kind === 'failed' ? 'failed' : 'idle');

  // State only disables a button on the next render; the ref blocks a double tap right away.
  const cooking = useRef(new Set<string>());
  // Mount and focus both trigger a read; only the latest one may update the screen, otherwise a
  // slower older read could put stale lists back.
  const latestLoad = useRef(0);
  const titleRef = useRef<Text>(null);
  const rootRef = useRef<View>(null);
  const segmentsRef = useRef<View>(null);
  const cardRefs = useRef(new Map<string, View>());
  const pulse = useRef(new Animated.Value(1)).current;

  const load = useCallback(async () => {
    const request = ++latestLoad.current;
    let next: ViewState;
    try {
      next = { kind: 'ready', kitchen: await kitchen.loadKitchen() };
    } catch {
      // A local read failure must not leave the skeleton spinning forever (§1.5).
      next = { kind: 'failed' };
    }
    if (request === latestLoad.current) setView(next);
  }, [kitchen]);

  // Refocusing keeps the current list on screen while it is re-read, instead of a skeleton flash.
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
    setView({ kind: 'loading' });
    void load();
  };

  const receive = () => {
    if (reduced) return;
    Animated.sequence([
      Animated.timing(pulse, {
        toValue: PULSE_SCALE,
        duration: PULSE_UP_MS,
        useNativeDriver: true,
      }),
      Animated.timing(pulse, {
        toValue: 1,
        duration: MOTION_FEEDBACK_MS - PULSE_UP_MS,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const land = (dishId: string) => {
    setFlight(null);
    setLaunchingDishId((current) => (current === dishId ? null : current));
    // Back from the recipe, the dish is under "Em preparo", where it now lives.
    setSegment('cooking');
    receive();
    announce(KITCHEN_COPY.opening);
    onOpenRecipe(dishId);
  };

  const flyToCooking = async (dishId: string, name: string, photoUri: string | null) => {
    if (reduced) return land(dishId);
    const [root, card, tabs] = await Promise.all([
      measure(rootRef.current),
      measure(cardRefs.current.get(dishId)),
      measure(segmentsRef.current),
    ]);
    if (!root || !card || !tabs) return land(dishId);
    setFlight({
      dishId,
      name,
      photoUri,
      from: { ...card, x: card.x - root.x, y: card.y - root.y },
      // "Em preparo" is the left half of the segmented control.
      to: { x: tabs.x - root.x + tabs.width / 4, y: tabs.y - root.y + tabs.height / 2 },
    });
  };

  const cook = async (dishId: string) => {
    if (cooking.current.has(dishId)) return;
    const candidate =
      view.kind === 'ready' ? view.kitchen.candidates.find((c) => c.dishId === dishId) : undefined;
    if (!candidate) return;
    cooking.current.add(dishId);
    setAttempts((current) => ({ ...current, [dishId]: 'downloading' }));
    announce(KITCHEN_COPY.downloadingA11y(candidate.name));
    let attempt: Exclude<CookAttempt, 'downloading'> | null;
    try {
      const result = await kitchen.startCooking(dishId);
      attempt =
        result.status === 'started' || result.status === 'already-cooking' ? null : result.status;
    } catch {
      attempt = 'failed';
    }
    cooking.current.delete(dishId);
    setAttempts(({ [dishId]: _previous, ...rest }) =>
      attempt ? { ...rest, [dishId]: attempt } : rest,
    );
    if (attempt) {
      announce(ATTEMPT_MESSAGE[attempt]);
      return;
    }
    setLaunchingDishId(dishId);
    await flyToCooking(dishId, candidate.name, candidate.photoUri);
  };

  const data = view.kind === 'ready' ? view.kitchen : null;
  const isEmpty = data !== null && data.cooking.length === 0 && data.candidates.length === 0;
  const shown: Segment = segment ?? (data && data.cooking.length === 0 ? 'candidates' : 'cooking');
  // Sections sit in their final place from the first frame, loading included.
  const showLists = !swapping && (view.kind === 'loading' || (data !== null && !isEmpty));

  const openSeal = (state: AllergenState, alert: CookingDish['alert'], ref: RefObject<unknown>) =>
    setSheet({ state, alert, returnFocusTo: ref });

  return (
    <SafeAreaView style={styles.screen}>
      <View ref={rootRef} collapsable={false} style={styles.root}>
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <Text style={styles.overline}>{KITCHEN_COPY.overline}</Text>
            <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
              {KITCHEN_COPY.title}
            </Text>
          </View>
          {!swapping && renderPlanSection ? renderPlanSection({ kitchenEmpty: isEmpty }) : null}
          {showLists ? (
            <Animated.View
              ref={segmentsRef}
              collapsable={false}
              style={{ transform: [{ scale: pulse }] }}
            >
              {/* No counters on the segments: RN12 forbids anything that reads as a backlog. */}
              <SegmentedControl
                options={SEGMENTS}
                selectedKey={shown}
                onChange={(key) => setSegment(key as Segment)}
                accessibilityLabel={KITCHEN_COPY.segments}
              />
            </Animated.View>
          ) : null}
        </View>

        <ScrollView contentContainerStyle={[styles.content, !showLists && styles.fill]}>
          {swapping ? (
            <PotStateView
              pot={pot.state}
              overline={KITCHEN_COPY.swapOverline}
              title={KITCHEN_COPY.swapTitle}
              message={KITCHEN_COPY.swapMessage}
              actionLabel={KITCHEN_COPY.retry}
              busyLabel={KITCHEN_COPY.swapBusy}
              onAction={retry}
            />
          ) : null}

          {!swapping && view.kind === 'loading' ? <KitchenSkeleton /> : null}

          {!swapping && view.kind === 'failed' ? (
            <PotStateView
              pot="burnt"
              alert
              overline={POT_COPY.burntOverline}
              title={KITCHEN_COPY.failedTitle}
              message={KITCHEN_COPY.failedMessage}
              actionLabel={KITCHEN_COPY.retry}
              onAction={retry}
            />
          ) : null}

          {!swapping && isEmpty ? (
            <PotStateView
              pot="forgotten"
              overline={KITCHEN_COPY.emptyOverline}
              title={KITCHEN_COPY.emptyTitle}
              message={KITCHEN_COPY.emptyMessage}
              actionLabel={KITCHEN_COPY.goToDiscover}
              onAction={onGoToDiscover}
            />
          ) : null}

          {!swapping && data && !isEmpty ? (
            shown === 'cooking' ? (
              data.cooking.length > 0 ? (
                data.cooking.map((dish) => (
                  <CookingCard
                    key={dish.dishId}
                    dish={dish}
                    onResume={onOpenRecipe}
                    onFinish={onFinish}
                    onSealPress={(d, ref) => openSeal(d.allergenState, d.alert, ref)}
                  />
                ))
              ) : (
                <SegmentEmpty text={KITCHEN_COPY.noCooking} />
              )
            ) : data.candidates.length > 0 ? (
              data.candidates.map((candidate, index) => (
                <CandidateCard
                  key={candidate.suggestionId}
                  candidate={candidate}
                  primary={index === 0 && data.cooking.length === 0}
                  attempt={attempts[candidate.dishId]}
                  onOpen={onOpenRecipe}
                  onCook={(dishId) => void cook(dishId)}
                  onSealPress={(c, ref) => openSeal(c.allergenState, null, ref)}
                  launching={launchingDishId === candidate.dishId}
                  hidden={flight?.dishId === candidate.dishId}
                  cardRef={(node) => {
                    if (node) cardRefs.current.set(candidate.dishId, node);
                    else cardRefs.current.delete(candidate.dishId);
                  }}
                />
              ))
            ) : (
              <SegmentEmpty text={KITCHEN_COPY.noCandidates} />
            )
          ) : null}
        </ScrollView>

        {/* Keyed: a second dish landing mid-flight starts its own flight instead of reusing this one. */}
        {flight ? (
          <FlyingCard key={flight.dishId} flight={flight} onLanded={() => land(flight.dishId)} />
        ) : null}
      </View>

      {sheet ? (
        <AllergenStateSheet
          state={sheet.state}
          alert={sheet.alert}
          returnFocusTo={sheet.returnFocusTo}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function SegmentEmpty({ text }: { text: string }) {
  return (
    <View style={styles.segmentEmpty}>
      <Pot state="idle" size="mini" />
      <Text style={styles.segmentEmptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  root: { flex: 1 },
  // Same title position as Discover and Collection, so switching tabs does not shift it.
  header: {
    gap: spacing.sm + spacing.xs,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  titleBlock: { gap: spacing.xxs },
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  title: { ...typography.title, color: colors.textPrimary },
  content: {
    gap: spacing.sm + spacing.xxs,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md - spacing.xxs,
    paddingBottom: spacing.md,
  },
  fill: { flexGrow: 1 },
  segmentEmpty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  segmentEmptyText: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
});
