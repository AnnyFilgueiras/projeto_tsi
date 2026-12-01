import { useKeepAwake } from 'expo-keep-awake';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  Button,
  FailClosedAlert,
  Icon,
  MOTION_DURATION_MS,
  Notice,
  POT_COPY,
  Pill,
  PotStateView,
  SegmentedControl,
  Skeleton,
  Toast,
  Topbar,
  announce,
  borderWidth,
  colors,
  focusAccessibility,
  fontWeight,
  radius,
  spacing,
  typography,
  usePotFlow,
  useReducedMotion,
} from '../../../shared';
import { listSafeSubstitutes, type RecipeFeature, type RecipeView } from '../domain';
import { AllergenStateSheet, allergenSummary } from './AllergenStateSheet';
import { RECIPE_COPY } from './copy';
import { IngredientsView } from './IngredientsView';
import { RecipeHeader } from './RecipeHeader';
import { StepsView } from './StepsView';
import { SubstitutionsSheet } from './SubstitutionsSheet';

export interface RecipeScreenProps {
  readonly dishId: string;
  readonly recipes: Pick<RecipeFeature, 'loadRecipe' | 'startCooking' | 'saveStep'>;
  readonly onBack: () => void;
  /** Opens another recipe (the base dish of a locked evolution, RN02). */
  readonly onOpenDish: (dishId: string) => void;
  readonly onRate: () => void;
  /**
   * Whether this screen is the one on top. Rating and the base dish are pushed over it, so it
   * stays mounted there and must not keep the screen awake for them (#140 risk 1).
   */
  readonly focused?: boolean;
}

type Tab = 'ingredients' | 'steps';
type Sheet =
  | {
      readonly kind: 'swaps';
      readonly ingredientId: string;
      readonly returnFocusTo: RefObject<unknown>;
    }
  | { readonly kind: 'seal' };
type Loaded = Extract<RecipeView, { status: 'downloaded' | 'remote' }>;

const TABS = [
  { key: 'ingredients', label: RECIPE_COPY.ingredientsTab },
  { key: 'steps', label: RECIPE_COPY.stepsTab },
] as const;

/** Own tag, so leaving the steps never releases a keep-awake held by someone else (dev menu). */
const KEEP_AWAKE_TAG = 'panelada-recipe-steps';
const TOAST_MS = 3000;
/** System font at 150% or more: the step buttons stack so their labels never get cut (§1.6). */
const STACK_FONT_SCALE = 1.5;

/** Keeps the screen on while mounted: only during the step-by-step (A04, P1 hands busy). */
function KeepScreenOn() {
  useKeepAwake(KEEP_AWAKE_TAG);
  return null;
}

/**
 * Offline recipe (§7, UX-02D / 08-receita.html). The current step lives here, not in the tabs,
 * so switching Ingredientes ↔ Passo a passo keeps it; every move is persisted so reopening
 * resumes there. "Aa" is screen state too: it lasts until the recipe is left.
 */
export function RecipeScreen({
  dishId,
  recipes,
  onBack,
  onOpenDish,
  onRate,
  focused = true,
}: RecipeScreenProps) {
  const [view, setView] = useState<RecipeView | null>(null);
  const [tab, setTab] = useState<Tab>('ingredients');
  const [step, setStep] = useState<number | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [starting, setStarting] = useState(false);
  const [startProblem, setStartProblem] = useState<'offline' | 'error' | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [large, setLarge] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // "Tentar novamente" first swaps the burnt pot for a fresh one (PANELA.md §5), as in Cozinha.
  const [swapping, setSwapping] = useState(false);
  const failed = loadFailed || view?.status === 'offline';
  const pot = usePotFlow(swapping ? 'busy' : failed ? 'failed' : 'idle');

  const scroll = useRef<ScrollView>(null);
  const stepsTop = useRef(0);
  const stepOffsets = useRef(new Map<number, number>());
  const pendingScroll = useRef(false);
  const titleRef = useRef<Text>(null);
  const alertRef = useRef<View>(null);
  const sealRef = useRef<View>(null);
  const swapButtons = useRef(new Map<string, View>());
  const arrived = useRef(false);
  // "Aa" pulses only the first time the steps show on this screen, not on every tab switch.
  const largeHinted = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();

  const showLoaded = useCallback((next: RecipeView) => {
    setView(next);
    if (next.status === 'downloaded' && next.currentStep !== null) {
      // A refreshed copy may have fewer steps than when the step was saved.
      setStep(Math.min(next.currentStep, Math.max(0, next.recipe.steps.length - 1)));
      setTab('steps');
    }
  }, []);

  const load = useCallback(async () => {
    setView(null);
    setLoadFailed(false);
    try {
      showLoaded(await recipes.loadRecipe(dishId));
    } catch {
      // Offline and 404 come back as views; anything else (no session, server error) lands here.
      setLoadFailed(true);
    }
  }, [dishId, recipes, showLoaded]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  // The swap is over once the pot leaves it: show whatever the reload brought meanwhile.
  useEffect(() => {
    if (swapping && pot.state !== 'swap') setSwapping(false);
  }, [swapping, pot.state]);

  // Arriving puts the screen reader on the fail-closed alert when there is one (it is the first
  // thing on the page and must be heard before anything else, §1.4c), else on the dish name.
  const loadedStatus = view?.status;
  const focusAlert = view !== null && 'safety' in view && view.safety.showAlert;
  useEffect(() => {
    if (arrived.current || (loadedStatus !== 'downloaded' && loadedStatus !== 'remote')) return;
    arrived.current = true;
    return focusAccessibility(focusAlert ? alertRef : titleRef);
  }, [loadedStatus, focusAlert]);

  const scrollToStep = useCallback(
    (index: number) => {
      const y = stepOffsets.current.get(index);
      if (y === undefined) return;
      scroll.current?.scrollTo({
        y: Math.max(0, stepsTop.current + y - spacing.md),
        animated: !reducedMotion,
      });
    },
    [reducedMotion],
  );

  // "Aa" and a new step change the heights above the current step, so the scroll is retried when
  // its new layout arrives (#140 risk 5), for as long as one transition lasts.
  useEffect(() => {
    if (tab !== 'steps' || step === null) return;
    pendingScroll.current = true;
    scrollToStep(step);
    const timer = setTimeout(() => (pendingScroll.current = false), MOTION_DURATION_MS);
    return () => clearTimeout(timer);
  }, [tab, step, large, scrollToStep]);

  const onStepLayout = (index: number, y: number) => {
    stepOffsets.current.set(index, y);
    if (pendingScroll.current && index === step) scrollToStep(index);
  };

  const showToast = (message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    announce(message);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  };

  const goToStep = (index: number) => {
    setStep(index);
    void recipes.saveStep(dishId, index);
    if (view?.status === 'downloaded') {
      const steps = view.recipe.steps;
      // Focus stays on the button that was pressed; the new step is spoken instead (P1).
      announce(RECIPE_COPY.stepAnnouncement(index + 1, steps.length, steps[index] ?? ''));
    }
  };

  const toggleLarge = () => {
    const next = !large;
    setLarge(next);
    showToast(next ? RECIPE_COPY.largeOn : RECIPE_COPY.largeOff);
  };

  useEffect(() => {
    if (tab === 'steps' && step !== null) largeHinted.current = true;
  }, [tab, step]);

  const retry = () => {
    if (!reducedMotion) {
      setSwapping(true);
      pot.retry();
    }
    void load();
  };

  const startCooking = async () => {
    const wasRemote = view?.status === 'remote';
    setStarting(true);
    setStartProblem(null);
    try {
      const result = await recipes.startCooking(dishId);
      if (result.status === 'offline') {
        setStartProblem('offline');
        announce(RECIPE_COPY.downloadOffline);
        return;
      }
      if (result.status === 'not-found') {
        setView({ status: 'not-found' });
        return;
      }
      const next = await recipes.loadRecipe(dishId);
      showLoaded(
        next.status === 'downloaded' ? { ...next, currentStep: next.currentStep ?? 0 } : next,
      );
      if (wasRemote && next.status === 'downloaded') showToast(RECIPE_COPY.downloaded);
    } catch {
      setStartProblem('error');
      announce(RECIPE_COPY.downloadFailed);
    } finally {
      setStarting(false);
    }
  };

  if (swapping) {
    return (
      <StateScreen onBack={onBack}>
        <PotStateView
          pot={pot.state}
          overline={RECIPE_COPY.swapOverline}
          title={RECIPE_COPY.swapTitle}
          message={RECIPE_COPY.swapMessage}
          actionLabel={RECIPE_COPY.retry}
          busyLabel={RECIPE_COPY.swapBusy}
          onAction={retry}
        />
      </StateScreen>
    );
  }

  if (loadFailed || view?.status === 'offline') {
    const offline = !loadFailed;
    return (
      <StateScreen onBack={onBack}>
        <PotStateView
          pot="burnt"
          alert
          overline={POT_COPY.burntOverline}
          title={offline ? RECIPE_COPY.offlineTitle : RECIPE_COPY.failedTitle}
          message={offline ? RECIPE_COPY.offlineMessage : RECIPE_COPY.failedMessage}
          actionLabel={RECIPE_COPY.retry}
          onAction={retry}
        />
      </StateScreen>
    );
  }

  if (view === null) return <LoadingState onBack={onBack} />;

  if (view.status === 'not-found') {
    return (
      <StateScreen onBack={onBack}>
        <PotStateView
          pot="forgotten"
          overline={RECIPE_COPY.notFoundOverline}
          title={RECIPE_COPY.notFoundTitle}
          message={RECIPE_COPY.notFoundMessage}
          actionLabel={RECIPE_COPY.back}
          onAction={onBack}
        />
      </StateScreen>
    );
  }

  const { recipe, safety, evolution } = view;
  const downloaded = view.status === 'downloaded';
  // RN02: a locked evolution keeps its steps readable only, even with a step saved from before.
  const cooking = downloaded && step !== null && !evolution.locked;
  const showSteps = downloaded && tab === 'steps';
  const baseDishId = evolution.baseDish?.id;
  const baseName = evolution.baseDish?.name ?? RECIPE_COPY.baseFallback;
  const swapsIngredient =
    sheet?.kind === 'swaps'
      ? recipe.ingredients.find((item) => item.ingredientId === sheet.ingredientId)
      : undefined;

  const openSwaps = (ingredientId: string) =>
    setSheet({
      kind: 'swaps',
      ingredientId,
      returnFocusTo: { current: swapButtons.current.get(ingredientId) ?? null },
    });

  return (
    <SafeAreaView style={styles.screen}>
      {focused && showSteps ? <KeepScreenOn /> : null}
      {/* Ingredientes shows the name as its own heading; the step-by-step moves it up here. */}
      <Topbar
        title={showSteps ? recipe.name : ''}
        titleRef={showSteps ? titleRef : undefined}
        leading="back"
        onLeadingPress={onBack}
        trailing={
          downloaded && !showSteps ? <Pill type="offline" label={RECIPE_COPY.available} /> : null
        }
      />

      <ScrollView ref={scroll} contentContainerStyle={styles.content}>
        {/* §1.4c: first on the page, never compacted, collapsed or dismissible at the top. */}
        {safety.showAlert ? (
          <View style={styles.padded}>
            <FailClosedAlert
              reasons={safety.reasons}
              matchedAllergens={safety.matchedAllergens}
              alertRef={alertRef}
            />
          </View>
        ) : null}

        {evolution.locked && baseDishId ? (
          <View style={styles.padded}>
            <View style={styles.locked} testID="evolution-locked">
              <View style={styles.lockedRow}>
                <View style={styles.lockIcon}>
                  <Icon name="lock" size={18} color={colors.primary} />
                </View>
                <View style={styles.lockedText}>
                  <Text style={styles.lockedTitle}>{RECIPE_COPY.lockedTitle}</Text>
                  <Text style={styles.lockedMessage}>{RECIPE_COPY.lockedMessage(baseName)}</Text>
                </View>
              </View>
              <Button
                label={RECIPE_COPY.openBase(baseName)}
                variant="secondary"
                size="sm"
                onPress={() => onOpenDish(baseDishId)}
              />
            </View>
          </View>
        ) : null}

        <RecipeHeader
          recipe={recipe}
          safety={safety}
          cuisineName={view.cuisineName}
          photoUri={downloaded ? view.photoUri : null}
          onSealPress={() => setSheet({ kind: 'seal' })}
          sealRef={sealRef}
          titleRef={showSteps ? undefined : titleRef}
          compact={showSteps}
        />

        {downloaded ? (
          <View style={styles.padded}>
            <SegmentedControl
              options={TABS}
              selectedKey={tab}
              onChange={(key) => setTab(key as Tab)}
              accessibilityLabel={RECIPE_COPY.tabs}
            />
          </View>
        ) : null}

        {showSteps ? (
          <View onLayout={(event) => (stepsTop.current = event.nativeEvent.layout.y)}>
            <StepsView
              steps={recipe.steps}
              currentStep={cooking ? step : null}
              onSelectStep={goToStep}
              large={large}
              onToggleLarge={toggleLarge}
              pulseLarge={!largeHinted.current}
              onFinish={onRate}
              onStepLayout={onStepLayout}
            />
          </View>
        ) : (
          <IngredientsView
            recipe={recipe}
            restrictions={view.restrictions}
            restrictedIngredientIds={safety.restrictedIngredientIds}
            onOpenSwaps={openSwaps}
            swapRef={(ingredientId) => (node: View | null) => {
              if (node) swapButtons.current.set(ingredientId, node);
              else swapButtons.current.delete(ingredientId);
            }}
          />
        )}
      </ScrollView>

      <View style={styles.footer}>
        {toast ? <Toast message={toast} /> : null}
        {/* Repeated right above the completion action so it is seen before rating (§1.4c). */}
        {safety.showAlert && downloaded ? (
          <FailClosedAlert
            reasons={safety.reasons}
            matchedAllergens={safety.matchedAllergens}
            size="compact"
          />
        ) : null}
        <Footer
          view={view}
          cooking={cooking}
          showSteps={showSteps}
          step={step}
          lastStep={recipe.steps.length - 1}
          baseName={baseName}
          starting={starting}
          startProblem={startProblem}
          stacked={fontScale >= STACK_FONT_SCALE}
          onStart={() => void startCooking()}
          onContinue={() => setTab('steps')}
          onStep={goToStep}
          onRate={onRate}
        />
      </View>

      {sheet?.kind === 'seal' ? (
        <AllergenStateSheet
          state={safety.allergenState}
          contents={allergenSummary(recipe)}
          returnFocusTo={sealRef}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'swaps' && swapsIngredient ? (
        <SubstitutionsSheet
          ingredientName={swapsIngredient.name}
          substitutes={listSafeSubstitutes(recipe, swapsIngredient.ingredientId, view.restrictions)}
          returnFocusTo={sheet.returnFocusTo}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

interface FooterProps {
  readonly view: Loaded;
  readonly cooking: boolean;
  readonly showSteps: boolean;
  readonly step: number | null;
  readonly lastStep: number;
  readonly baseName: string;
  readonly starting: boolean;
  readonly startProblem: 'offline' | 'error' | null;
  readonly stacked: boolean;
  readonly onStart: () => void;
  readonly onContinue: () => void;
  readonly onStep: (index: number) => void;
  readonly onRate: () => void;
}

function Footer(props: FooterProps) {
  const { view, cooking, showSteps, step, lastStep, starting, startProblem, stacked } = props;
  const startLabel = view.status === 'remote' ? RECIPE_COPY.cookNow : RECIPE_COPY.start;

  // RN02: a locked evolution can be read, never cooked or rated. The reason travels with the
  // button, so a screen reader hears why it is off ("…, desativado. Conclua X para liberar").
  if (view.evolution.locked) {
    const caption = RECIPE_COPY.lockedCaption(props.baseName);
    return (
      <>
        <Button
          label={startLabel}
          size="lg"
          disabled
          onPress={props.onStart}
          accessibilityLabel={`${startLabel}. ${caption}`}
        />
        <Text
          style={styles.caption}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {caption}
        </Text>
      </>
    );
  }

  if (!cooking) {
    return (
      <>
        {startProblem ? (
          <Notice
            type={startProblem === 'offline' ? 'offline' : 'error'}
            message={
              startProblem === 'offline' ? RECIPE_COPY.downloadOffline : RECIPE_COPY.downloadFailed
            }
          />
        ) : null}
        <Button
          label={startLabel}
          size="lg"
          onPress={props.onStart}
          loadingLabel={starting ? RECIPE_COPY.downloading : undefined}
          testID="start-cooking"
        />
      </>
    );
  }

  if (!showSteps || step === null) {
    return (
      <Button
        label={RECIPE_COPY.continueAt((step ?? 0) + 1)}
        size="lg"
        onPress={props.onContinue}
        testID="continue-steps"
      />
    );
  }

  const last = step >= lastStep;
  const previous = (
    <View style={stacked ? null : styles.previous}>
      <Button
        label={RECIPE_COPY.previous}
        accessibilityLabel={RECIPE_COPY.previousA11y}
        variant="secondary"
        size="lg"
        disabled={step === 0}
        onPress={() => props.onStep(step - 1)}
        testID="previous-step"
      />
    </View>
  );
  // §7.7: on the last step "Próximo" becomes the completion action.
  const next = (
    <View style={stacked ? null : styles.next}>
      {last ? (
        <Button
          label={RECIPE_COPY.finishAndRate}
          size="lg"
          onPress={props.onRate}
          testID="finish-and-rate"
        />
      ) : (
        <Button
          label={RECIPE_COPY.next}
          accessibilityLabel={RECIPE_COPY.nextA11y}
          size="lg"
          onPress={() => props.onStep(step + 1)}
          testID="next-step"
        />
      )}
    </View>
  );
  // Stacked at large font: "Próximo" stays at the bottom, closest to the thumb.
  return (
    <View style={stacked ? styles.stepNavStacked : styles.stepNav}>
      {previous}
      {next}
    </View>
  );
}

function StateScreen({
  onBack,
  children,
}: {
  readonly onBack: () => void;
  readonly children: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.screen}>
      <Topbar title="" leading="back" onLeadingPress={onBack} />
      <ScrollView contentContainerStyle={styles.state}>{children}</ScrollView>
    </SafeAreaView>
  );
}

function LoadingState({ onBack }: { readonly onBack: () => void }) {
  return (
    <SafeAreaView style={styles.screen}>
      <Topbar title="" leading="back" onLeadingPress={onBack} />
      <View
        style={[styles.padded, styles.skeletonLines]}
        accessible
        accessibilityLabel={RECIPE_COPY.loading}
      >
        <Skeleton height={170} radius="md" />
        <Skeleton height={20} width="60%" />
        {[0, 1, 2, 3].map((line) => (
          <Skeleton key={line} height={48} />
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: spacing.md - spacing.xxs, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  padded: { paddingHorizontal: spacing.md },
  state: { flexGrow: 1, paddingHorizontal: spacing.md + spacing.xs },
  locked: {
    gap: spacing.sm,
    padding: spacing.sm + spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.primarySoft,
  },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + spacing.xxs },
  lockIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  lockedText: { flex: 1, gap: spacing.xxs },
  lockedTitle: { ...typography.caption, color: colors.primary, ...fontWeight.bold },
  lockedMessage: { ...typography.caption, color: colors.textSecondary },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + spacing.xs,
    paddingBottom: spacing.md,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  // 1 : 1.4 (08-receita.html): the forward action is the bigger, easier target.
  stepNav: { flexDirection: 'row', gap: spacing.sm },
  stepNavStacked: { gap: spacing.sm },
  previous: { flex: 1 },
  next: { flex: 1.4 },
  caption: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
  skeletonLines: { gap: spacing.sm, paddingTop: spacing.sm },
});
