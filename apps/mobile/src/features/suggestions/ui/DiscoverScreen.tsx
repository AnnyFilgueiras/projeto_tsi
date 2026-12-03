import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  borderWidth,
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../shared/theme';
import {
  AllergenScopeBanner,
  Button,
  Icon,
  POT_COPY,
  PotStateView,
  TextLink,
  announce,
  focusAccessibility,
  useAnnounceOnChange,
  usePotFlow,
  useReducedMotionSetting,
} from '../../../shared/ui';
import type {
  ActionOutcome,
  LoadOutcome,
  RoundSnapshot,
  SuggestionRound,
} from '../domain/suggestion-round';
import { DISCOVER_COPY } from './copy';
import { DecisionPill } from './DecisionPill';
import { DiscoverSkeleton } from './DiscoverSkeleton';
import { RoundBar } from './RoundBar';
import { SuggestionCard } from './SuggestionCard';
import type { SwipeDecision } from './swipe';
import { useDeckMotion } from './useDeckMotion';
import { useScreenReaderEnabled } from './useScreenReaderEnabled';

export interface DiscoverScreenProps {
  /** Session-wide round created once by the composition root (A8). */
  readonly round: SuggestionRound;
  /** A new value reloads the round (the route bumps it after a Profile change). */
  readonly refreshKey?: number;
  /**
   * False while another tab or screen is in front. Tabs stay mounted, so leaving is the moment
   * the "Desfazer" window closes and a pending discard is sent.
   */
  readonly focused?: boolean;
  readonly onOpenRecipe: (dishId: string) => void;
  readonly onGoToKitchen: () => void;
  readonly onGoToProfile: () => void;
}

type ViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly round: RoundSnapshot }
  | { readonly kind: 'offline' }
  | { readonly kind: 'failed' };

type PillState =
  | { readonly kind: 'approved' }
  /** `undoable`: the discard is still pending, so "Desfazer" can bring the card back. */
  | { readonly kind: 'discarded'; readonly undoable: boolean }
  | { readonly kind: 'error'; readonly message: string };

// 04-descobrir.html: "Foi para Candidatas" stays 3 s, "Descartada · Desfazer" 3.5 s (H3).
export const APPROVED_PILL_MS = 3000;
export const DISCARDED_PILL_MS = 3500;
export const ERROR_PILL_MS = 3000;
// UX-07: short pause before nudging the first card so the user sees it settled first.
export const PEEK_DELAY_MS = 450;

const PILL_MESSAGE: Readonly<Record<Exclude<PillState['kind'], 'error'>, string>> = {
  approved: DISCOVER_COPY.approvedPill,
  discarded: DISCOVER_COPY.discardedPill,
};

const pillMessage = (pill: PillState) =>
  pill.kind === 'error' ? pill.message : PILL_MESSAGE[pill.kind];

const failureMessage = (outcome: Exclude<ActionOutcome, 'done'>) =>
  outcome === 'offline' ? DISCOVER_COPY.actionOffline : DISCOVER_COPY.actionFailed;

export function DiscoverScreen({
  round,
  refreshKey = 0,
  focused = true,
  onOpenRecipe,
  onGoToKitchen,
  onGoToProfile,
}: DiscoverScreenProps) {
  const reducedSetting = useReducedMotionSetting();
  const reduced = reducedSetting === true;
  const screenReader = useScreenReaderEnabled();
  const [view, setView] = useState<ViewState>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [pill, setPill] = useState<PillState | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  // "Tentar novamente" first swaps the burnt pot for a fresh one (PANELA.md §5).
  const [swapping, setSwapping] = useState(false);
  const [deckHeight, setDeckHeight] = useState(0);
  const pot = usePotFlow(
    swapping ? 'busy' : view.kind === 'offline' || view.kind === 'failed' ? view.kind : 'idle',
  );

  const pillTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peeked = useRef(false);
  // `busy` only disables the buttons on the next render; the ref blocks a second tap right away.
  const deciding = useRef(false);
  const mounted = useRef(true);
  const latestLoad = useRef(0);
  // Set by a decision or an undo: the next card that shows up takes the reader focus.
  const focusNextCard = useRef(false);
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const hintOpenRef = useRef(hintOpen);
  hintOpenRef.current = hintOpen;
  const titleRef = useRef<Text>(null);
  const cardRef = useRef<View>(null);

  const showRound = useCallback(() => setView({ kind: 'ready', round: round.snapshot() }), [round]);

  const load = useCallback(async () => {
    const request = ++latestLoad.current;
    // A reload follows a Profile change: the old cards may break the new restrictions (RN08),
    // so they must not stay on screen, or stay actionable, while the new round is fetched.
    setView({ kind: 'loading' });
    let outcome: LoadOutcome;
    try {
      outcome = await round.loadSuggestions();
    } catch {
      // A local read failure must not leave the skeleton spinning forever (§1.5).
      outcome = { status: 'failed' };
    }
    if (request !== latestLoad.current || !mounted.current) return;
    if (outcome.status === 'ready') {
      const { status: _status, ...snapshot } = outcome;
      setView({ kind: 'ready', round: snapshot });
    } else {
      setView({ kind: outcome.status });
    }
  }, [round]);

  const closePill = useCallback(() => {
    if (pillTimer.current) clearTimeout(pillTimer.current);
    pillTimer.current = null;
    setPill(null);
  }, []);

  const clearPeekTimer = useCallback(() => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = null;
  }, []);

  const motion = useDeckMotion({
    reduced,
    enabled: !busy,
    onSwipe: (decision) => void decide(decision),
  });

  const interruptPeek = useCallback(
    (settle: 'spring' | 'none') => {
      clearPeekTimer();
      peeked.current = true;
      motion.cancelPeek({ settle });
    },
    [clearPeekTimer, motion],
  );

  const showPill = (next: PillState, durationMs: number, onExpire?: () => void) => {
    if (pillTimer.current) clearTimeout(pillTimer.current);
    pillTimer.current = null;
    setPill(next);
    // Spoken without moving the focus (4.1.3); the pill itself is not a live region.
    announce(pillMessage(next));
    // With a reader on, the pill waits for the next action instead of a timer (2.2.1).
    if (screenReader) return;
    pillTimer.current = setTimeout(() => {
      pillTimer.current = null;
      setPill(null);
      onExpire?.();
    }, durationMs);
  };

  // The undo window is over: send the discard. If that fails, the card is back on top.
  const commitDiscard = async () => {
    const outcome = await round.commitDiscard();
    if (outcome === 'done' || !mounted.current) return;
    // The card is back on top; its own hint bubble starts closed.
    setHintOpen(false);
    showRound();
    // Away from the tab, or a decision already reporting this same failure: just restore.
    if (!focusedRef.current || deciding.current) return;
    motion.shake();
    showPill({ kind: 'error', message: failureMessage(outcome) }, ERROR_PILL_MS);
  };

  const decide = async (decision: SwipeDecision) => {
    if (deciding.current || view.kind !== 'ready') return;
    const current = view.round.cards[0];
    if (!current) return;
    deciding.current = true;
    setBusy(true);
    interruptPeek('none');
    closePill();
    setHintOpen(false);

    let outcome: ActionOutcome;
    try {
      outcome =
        decision === 'approve'
          ? await round.approveSuggestion(current.suggestionId)
          : await round.discardSuggestion(current.suggestionId);
    } catch {
      outcome = 'failed';
    }

    if (outcome === 'done') {
      await motion.flyOut(decision);
      if (!mounted.current) return;
      showRound();
      motion.enter();
      focusNextCard.current = true;
      if (decision === 'approve') showPill({ kind: 'approved' }, APPROVED_PILL_MS);
      else if (round.hasPendingDiscard()) {
        showPill(
          { kind: 'discarded', undoable: true },
          DISCARDED_PILL_MS,
          () => void commitDiscard(),
        );
      } else {
        // Sent straight away after a failure (offline mode): already final, nothing to undo.
        showPill({ kind: 'discarded', undoable: false }, APPROVED_PILL_MS);
      }
    } else if (mounted.current) {
      // Stage 1 (ADR-008): nothing was saved. A pending discard that failed is back on top.
      showRound();
      motion.shake();
      showPill({ kind: 'error', message: failureMessage(outcome) }, ERROR_PILL_MS);
    }
    deciding.current = false;
    setBusy(false);
  };

  const undo = () => {
    closePill();
    if (!round.undoDiscard()) return;
    showRound();
    motion.enter();
    focusNextCard.current = true;
  };

  const openRecipe = (dishId: string) => {
    interruptPeek('none');
    closePill();
    onOpenRecipe(dishId);
  };

  const goToKitchen = () => {
    interruptPeek('none');
    closePill();
    onGoToKitchen();
  };

  const retry = () => {
    if (!reduced) {
      setSwapping(true);
      pot.retry();
    }
    void load();
  };

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Entering the tab puts the screen reader on the title, read as a header (WCAG 2.4.2).
  useEffect(() => focusAccessibility(titleRef), [refreshKey]);

  // Leaving the tab closes the undo window: the notice goes and the discard is sent.
  useEffect(() => {
    if (focused) return;
    clearPeekTimer();
    motion.cancelPeek({ settle: 'none' });
    closePill();
    setHintOpen(false);
    void commitDiscard();
    // Runs on the focus change alone; re-running it on every render would send the discard early.
  }, [focused]);

  // Backgrounding is not a blur, and the OS may kill the app there: send the discard first.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') void round.commitDiscard();
    });
    return () => subscription.remove();
  }, [round]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearPeekTimer();
      motion.cancelPeek({ settle: 'none' });
      if (pillTimer.current) clearTimeout(pillTimer.current);
      void round.commitDiscard();
    };
  }, [round, clearPeekTimer, motion]);

  // The swap is over once the pot leaves it: show whatever the reload brought meanwhile.
  useEffect(() => {
    if (swapping && pot.state !== 'swap') setSwapping(false);
  }, [swapping, pot.state]);

  const current = view.kind === 'ready' ? view.round.cards[0] : undefined;
  const done = view.kind === 'ready' && !current;

  // One-shot swipe nudge on the first ready card so users notice the card is draggable (UX-07).
  useEffect(() => {
    if (!focused || swapping || view.kind !== 'ready' || !current || busy) return;
    if (reducedSetting !== false || peeked.current) return;
    clearPeekTimer();
    peekTimer.current = setTimeout(() => {
      peekTimer.current = null;
      if (!mounted.current || !focusedRef.current || peeked.current) return;
      peeked.current = true;
      motion.peek();
    }, PEEK_DELAY_MS);
    return clearPeekTimer;
  }, [focused, swapping, view.kind, current, busy, reducedSetting, clearPeekTimer, motion]);

  // After a decision the reader lands on the next card, as the prototype asks.
  useEffect(() => {
    if (!focusNextCard.current || !current) return;
    focusNextCard.current = false;
    return focusAccessibility(cardRef);
  }, [current]);

  useAnnounceOnChange(done ? DISCOVER_COPY.doneTitle : null);

  const showActions = !swapping && (view.kind === 'loading' || current !== undefined);
  const actionsDisabled = busy || !current;
  const remaining = view.kind === 'ready' ? view.round.cards.length : 0;
  const total = view.kind === 'ready' ? view.round.total : 0;

  return (
    <SafeAreaView style={styles.screen}>
      <View
        style={styles.screen}
        testID="discover-screen"
        // Any touch outside closes the hint bubble (WCAG 1.4.13) and interrupts a pending/active peek.
        onStartShouldSetResponderCapture={() => {
          if (hintOpenRef.current) setHintOpen(false);
          if (peekTimer.current) {
            clearPeekTimer();
            peeked.current = true;
          }
          motion.cancelPeek({ settle: 'spring' });
          return false;
        }}
      >
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.titleBlock}>
              <Text style={styles.overline}>{DISCOVER_COPY.overline}</Text>
              <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
                {DISCOVER_COPY.title}
              </Text>
            </View>
            {view.kind === 'ready' && total > 0 ? (
              <Text
                style={styles.position}
                accessibilityLabel={DISCOVER_COPY.positionA11y(
                  Math.min(view.round.position, total),
                  total,
                )}
              >
                {DISCOVER_COPY.position(Math.min(view.round.position, total), total)}
              </Text>
            ) : null}
          </View>
          {view.kind === 'ready' && total > 0 ? (
            <RoundBar total={total} decided={total - remaining} />
          ) : null}
        </View>

        {view.kind === 'ready' && view.round.hasRestrictions && current ? (
          <View style={styles.banner}>
            <AllergenScopeBanner size="compact" />
          </View>
        ) : null}

        <View style={styles.stage}>
          <ScrollView contentContainerStyle={styles.content}>
            {swapping ? (
              <PotStateView
                pot={pot.state}
                overline={DISCOVER_COPY.swapOverline}
                title={DISCOVER_COPY.swapTitle}
                message={DISCOVER_COPY.swapMessage}
                actionLabel={DISCOVER_COPY.retry}
                busyLabel={DISCOVER_COPY.swapBusy}
                onAction={retry}
              />
            ) : null}

            {!swapping && view.kind === 'loading' ? (
              <View style={styles.deck}>
                <DiscoverSkeleton />
              </View>
            ) : null}

            {!swapping && current ? (
              <View
                style={styles.deck}
                onLayout={(event) => setDeckHeight(event.nativeEvent.layout.height)}
              >
                <View style={styles.stack}>
                  {/* Next cards as darker cream layers behind the front one; decoration only. */}
                  {remaining > 2 ? <View style={[styles.layer, styles.layerFar]} /> : null}
                  {remaining > 1 ? <View style={[styles.layer, styles.layerNear]} /> : null}
                  {/* No key per card on purpose: the motion runs on the native driver, and a new view
                    would leave the next card stuck at the opacity the old one flew out with. */}
                  <SuggestionCard
                    card={current}
                    loadPhoto={round.photoUri}
                    onOpen={openRecipe}
                    onDecide={(decision) => void decide(decision)}
                    motion={motion}
                    hintOpen={hintOpen}
                    onOpenHint={() => setHintOpen(true)}
                    cardRef={cardRef}
                    maxHeight={deckHeight > 0 ? deckHeight - spacing.lg : undefined}
                  />
                </View>
              </View>
            ) : null}

            {!swapping && done ? (
              <View style={styles.stateBlock}>
                {/* The inner View stops PotStateView's own flexGrow from pushing the link to the
                    bottom: the pot, text and link stay together, centered. */}
                <View>
                  <PotStateView
                    pot="cooking"
                    overline={DISCOVER_COPY.doneOverline}
                    title={DISCOVER_COPY.doneTitle}
                    message={DISCOVER_COPY.doneMessage}
                    actionLabel={DISCOVER_COPY.goToKitchen}
                    onAction={goToKitchen}
                  />
                </View>
                <TextLink label={DISCOVER_COPY.adjustProfile} onPress={onGoToProfile} />
              </View>
            ) : null}

            {!swapping && view.kind === 'offline' ? (
              <View style={styles.stateBlock}>
                {/* The inner View stops PotStateView's own flexGrow from pushing the link to the
                    bottom: the pot, text and link stay together, centered. */}
                <View>
                  <PotStateView
                    pot={pot.state}
                    alert
                    overline={POT_COPY.burntOverline}
                    title={DISCOVER_COPY.offlineTitle}
                    message={DISCOVER_COPY.offlineMessage}
                    actionLabel={DISCOVER_COPY.retry}
                    onAction={retry}
                  />
                </View>
                <TextLink label={DISCOVER_COPY.goToKitchen} onPress={onGoToKitchen} />
              </View>
            ) : null}

            {!swapping && view.kind === 'failed' ? (
              <PotStateView
                pot={pot.state}
                alert
                overline={POT_COPY.burntOverline}
                title={DISCOVER_COPY.failedTitle}
                message={DISCOVER_COPY.failedMessage}
                actionLabel={DISCOVER_COPY.retry}
                onAction={retry}
              />
            ) : null}
          </ScrollView>

          {pill ? (
            <View style={styles.pillSlot} pointerEvents="box-none">
              <DecisionPill
                // A new notice drops in again instead of swapping its text in place.
                key={pill.kind}
                message={pillMessage(pill)}
                alert={pill.kind === 'error'}
                actionLabel={
                  pill.kind === 'approved'
                    ? DISCOVER_COPY.approvedPillAction
                    : pill.kind === 'discarded' && pill.undoable
                      ? DISCOVER_COPY.discardedPillAction
                      : undefined
                }
                onAction={
                  pill.kind === 'approved'
                    ? goToKitchen
                    : pill.kind === 'discarded' && pill.undoable
                      ? undo
                      : undefined
                }
              />
            </View>
          ) : null}
        </View>

        {/* Fixed footer in the thumb zone: decisions in a row without moving the hand (A03).
            Shown disabled while loading so nothing jumps when the card arrives. */}
        {showActions ? (
          <View style={styles.actions}>
            <Pressable
              onPress={() => void decide('discard')}
              disabled={actionsDisabled}
              accessibilityRole="button"
              accessibilityLabel={DISCOVER_COPY.discard}
              accessibilityState={{ disabled: actionsDisabled }}
              style={({ pressed }) => [
                styles.discard,
                actionsDisabled && styles.discardDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Icon
                name="close"
                size={22}
                color={actionsDisabled ? colors.textSecondary : colors.primary}
              />
            </Pressable>
            <View style={styles.approve}>
              <Button
                label={DISCOVER_COPY.approve}
                icon="heart"
                size="lg"
                disabled={actionsDisabled}
                onPress={() => void decide('approve')}
              />
            </View>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleBlock: { flexShrink: 1, gap: spacing.xxs },
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  title: { ...typography.title, color: colors.textPrimary },
  position: { ...typography.caption, color: colors.textSecondary },
  banner: { paddingHorizontal: spacing.md },
  stateBlock: { flexGrow: 1, justifyContent: 'center' },
  stage: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  // The 4:3 card keeps its own height, centered in the free space between header and footer.
  deck: { flex: 1, justifyContent: 'center' },
  // Room under the card for the two layers to peek out.
  stack: { paddingBottom: spacing.lg },
  layer: { position: 'absolute', top: 0, borderRadius: radius.md },
  layerNear: {
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.md,
    backgroundColor: colors.surfaceAlt,
  },
  layerFar: {
    left: spacing.md,
    right: spacing.md,
    bottom: spacing.xs,
    backgroundColor: colors.control,
    opacity: 0.45,
  },
  pillSlot: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  discard: {
    width: touchTarget.comfortable,
    height: touchTarget.comfortable,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
  },
  discardDisabled: { borderColor: colors.border },
  pressed: { backgroundColor: colors.surface },
  approve: { flex: 1 },
});
