import { ALLERGEN_CODES, type AllergenCode } from '@panelada/allergen-rules/rules';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../../shared/theme';
import {
  ALLERGEN_LABELS,
  MOTION_DURATION_MS,
  POT_COPY,
  PotStateView,
  Skeleton,
  Toast,
  focusAccessibility,
  useReducedMotion,
  usePotFlow,
} from '../../../shared/ui';
import type { ProfileSnapshot } from '../domain/profile-snapshot';
import type { RegisterRestrictions, RestrictionsRetry } from '../domain/register-restrictions';
import type { RevokeRestriction, RevokeRetry } from '../domain/revoke-restriction';
import type { CuisineOption, SavePreferencesResult } from '../domain/save-culinary-preferences';
import { AddRestrictionSheet } from './AddRestrictionSheet';
import { PROFILE_COPY } from './copy';
import { CuisinesSheet } from './CuisinesSheet';
import { AccountCard, CuisinesCard, RemindersCard, RestrictionsCard } from './ProfileCards';
import { RemoveRestrictionSheet } from './RemoveRestrictionSheet';
import type { SheetError } from './sheet-error';

export interface ProfileScreenProps {
  readonly readProfile: () => Promise<ProfileSnapshot>;
  readonly listCuisines: () => Promise<readonly CuisineOption[]>;
  readonly registerRestrictions: RegisterRestrictions;
  readonly revokeRestriction: RevokeRestriction;
  /**
   * Sends the whole list, empty included: unchecking the last cuisine must reach the server.
   * Wired to `CulinaryPreferencesStore.save`, never to `createSaveCulinaryPreferences`, which
   * skips empty lists for onboarding (RN10).
   */
  readonly savePreferences: (cuisineIds: readonly string[]) => Promise<SavePreferencesResult>;
  /** Summary of the "Lembretes" row, formatted outside this feature (A1); null while it loads. */
  readonly reminderSummary?: string | null;
  /** Whether the screen is focused in its navigator (defaults to true for standalone renders). */
  readonly focused?: boolean;
  /** Opens the Reminders screen; without it the row is not shown. */
  readonly onOpenReminders?: () => void;
}

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly profile: ProfileSnapshot }
  | { readonly kind: 'failed' };

interface RemoveState {
  readonly code: string;
  readonly busy: boolean;
  readonly error: SheetError | null;
}

interface AddState {
  readonly picked: readonly AllergenCode[];
  readonly consent: boolean;
  readonly consentInvalid: boolean;
  /** Blocked saves without consent: each one shakes and focuses the consent card again. */
  readonly attempt: number;
  readonly busy: boolean;
  readonly error: SheetError | null;
  /** Resumes an offline attempt; dropped as soon as the selection changes. */
  readonly retry?: RestrictionsRetry;
}

interface CuisinesState {
  readonly busy: boolean;
  readonly error: SheetError | null;
}

const EMPTY_ADD: AddState = {
  picked: [],
  consent: false,
  consentInvalid: false,
  attempt: 0,
  busy: false,
  error: null,
};

const TOAST_MS = 4000;
const SKELETON_HEIGHTS = [170, 110, 80] as const;

/**
 * Profile tab (US09, RN09, RN10; UX-02 07-perfil.html): account placeholder, active restrictions
 * with removal and the culinary preferences. Every change goes to the server first and the screen
 * re-reads the local copy only after it is confirmed (ADR-008 Stage 1), so an offline attempt
 * leaves everything as it was and the sheet stays open with what was chosen.
 */
export function ProfileScreen(props: ProfileScreenProps) {
  const { readProfile, listCuisines, focused = true } = props;
  const reduced = useReducedMotion();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [cuisines, setCuisines] = useState<readonly CuisineOption[]>([]);
  const [remove, setRemove] = useState<RemoveState | null>(null);
  const [add, setAdd] = useState<AddState | null>(null);
  const [editing, setEditing] = useState<CuisinesState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  // "Tentar novamente" first swaps the burnt pot for a fresh one (PANELA.md §5).
  const [swapping, setSwapping] = useState(false);
  const pot = usePotFlow(swapping ? 'busy' : load.kind === 'failed' ? 'failed' : 'idle');

  // Kept per code across sheet openings: a resent revoke must reuse its opId (idempotency key).
  const revokeRetries = useRef(new Map<string, RevokeRetry>());
  // State only disables a button on the next render; the ref blocks a double tap right away.
  const pending = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const badgeTouch = useRef(false);
  const lastRemove = useRef<RemoveState | null>(null);
  const lastAdd = useRef<AddState>(EMPTY_ADD);

  // Focus targets (WCAG 2.4.3): where the reader goes when a sheet closes.
  const titleRef = useRef<Text>(null);
  const restrictionsTitleRef = useRef<Text>(null);
  const addRef = useRef<View>(null);
  const editRef = useRef<View>(null);
  const removeRefs = useRef(new Map<string, View>());
  const opener = useRef<unknown>(null);
  /** After a removal the X is gone: the focus moves on to "Adicionar" (07-perfil.html). */
  const changed = useRef(false);
  const returnFocus = useMemo<RefObject<unknown>>(
    () => ({
      get current() {
        if (changed.current) return addRef.current ?? restrictionsTitleRef.current;
        return opener.current;
      },
    }),
    [],
  );

  const refresh = useCallback(async () => {
    try {
      const profile = await readProfile();
      setLoad({ kind: 'ready', profile });
    } catch {
      setLoad({ kind: 'failed' });
    }
  }, [readProfile]);

  useEffect(() => {
    void refresh();
    listCuisines()
      .then(setCuisines)
      .catch(() => setCuisines([]));
  }, [refresh, listCuisines]);

  const hasBlurred = useRef(false);

  // Arriving on the tab (or returning from a stacked screen like Reminders) puts the reader on
  // the title, read as a header (WCAG 2.4.2). Waiting MOTION_DURATION_MS on return avoids
  // TalkBack dropping focus while the native stack exit animation still hides this screen.
  useEffect(() => {
    if (!focused) {
      hasBlurred.current = true;
      return;
    }
    return focusAccessibility(
      titleRef,
      hasBlurred.current && !reduced ? MOTION_DURATION_MS : undefined,
    );
  }, [focused, reduced]);

  // The swap is over once the pot leaves it: show whatever the reload brought meanwhile.
  useEffect(() => {
    if (swapping && pot.state !== 'swap') setSwapping(false);
  }, [swapping, pot.state]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  function showToast(message: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }

  /** Chips grow in and shrink out instead of jumping; a still swap with reduced motion. */
  function animateNextLayout() {
    if (reduced) return;
    LayoutAnimation.configureNext(
      LayoutAnimation.create(MOTION_DURATION_MS, 'easeInEaseOut', 'scaleXY'),
    );
  }

  function retryLoad() {
    if (!reduced) {
      setSwapping(true);
      pot.retry();
    }
    setLoad({ kind: 'loading' });
    void refresh();
  }

  function openSheet(from: unknown) {
    changed.current = false;
    opener.current = from;
    setTipOpen(false);
  }

  if (swapping || load.kind !== 'ready') {
    return (
      <SafeAreaView style={styles.screen}>
        <Header titleRef={titleRef} />
        <ScrollView contentContainerStyle={[styles.content, styles.fill]}>
          {swapping ? (
            <PotStateView
              pot={pot.state}
              overline={PROFILE_COPY.swapOverline}
              title={PROFILE_COPY.swapTitle}
              message={PROFILE_COPY.loadFailedDetail}
              actionLabel={PROFILE_COPY.retry}
              busyLabel={PROFILE_COPY.swapBusy}
              onAction={retryLoad}
            />
          ) : load.kind === 'failed' ? (
            <PotStateView
              pot="burnt"
              alert
              overline={POT_COPY.burntOverline}
              title={PROFILE_COPY.loadFailed}
              message={PROFILE_COPY.loadFailedDetail}
              actionLabel={PROFILE_COPY.retry}
              onAction={retryLoad}
              testID="profile-failed"
            />
          ) : (
            <View
              style={styles.skeleton}
              accessible
              accessibilityLabel={PROFILE_COPY.loading}
              accessibilityState={{ busy: true }}
              testID="profile-loading"
            >
              {SKELETON_HEIGHTS.map((height) => (
                <Skeleton key={height} height={height} radius="md" />
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const { profile } = load;
  const hasRestrictions = profile.restrictions.length > 0;

  async function confirmRemove() {
    if (!remove || pending.current) return;
    const { code } = remove;
    pending.current = true;
    setRemove({ code, busy: true, error: null });
    let error: SheetError | null = null;
    try {
      const result = await props.revokeRestriction({
        code,
        retry: revokeRetries.current.get(code),
      });
      if (result.status === 'unavailable') {
        revokeRetries.current.set(code, result.retry);
        error = 'offline';
      } else {
        revokeRetries.current.delete(code);
        if (result.status === 'rejected') error = 'failed';
      }
    } catch {
      error = 'failed';
    }
    pending.current = false;
    if (error) {
      setRemove({ code, busy: false, error });
      return;
    }
    changed.current = true;
    animateNextLayout();
    // Reload before closing: the sheet hands the focus back 100 ms after it closes, and by then
    // the target ("Adicionar", or the card title once the last chip is gone) must already be the
    // one on screen, not the old button that the reload is about to unmount.
    await refresh();
    setRemove(null);
    showToast(PROFILE_COPY.removed(nameOf(code)));
  }

  async function saveAdd() {
    if (!add || pending.current || add.picked.length === 0) return;
    // An active restriction means the consent is already on record (RN09); ask only when none.
    const consented = hasRestrictions || add.consent;
    if (!consented) {
      setAdd({ ...add, consentInvalid: true, attempt: add.attempt + 1 });
      return;
    }
    pending.current = true;
    setAdd({ ...add, busy: true, error: null, consentInvalid: false });
    try {
      const result = await props.registerRestrictions({
        codes: add.picked,
        consented,
        retry: add.retry,
      });
      pending.current = false;
      if (result.status === 'saved') {
        animateNextLayout();
        setAdd(null);
        await refresh();
        showToast(PROFILE_COPY.added(add.picked.length));
        return;
      }
      const consentMissing = result.status === 'consent-required';
      setAdd({
        ...add,
        busy: false,
        consentInvalid: consentMissing,
        attempt: consentMissing ? add.attempt + 1 : add.attempt,
        error:
          result.status === 'unavailable'
            ? 'offline'
            : result.status === 'rejected'
              ? 'failed'
              : null,
        retry: result.status === 'unavailable' ? result.retry : undefined,
      });
    } catch {
      pending.current = false;
      setAdd({ ...add, busy: false, error: 'failed' });
    }
  }

  function toggleAddCode(code: AllergenCode) {
    if (!add || add.busy) return;
    const picked = add.picked.includes(code)
      ? add.picked.filter((item) => item !== code)
      : [...add.picked, code];
    // A different selection is a new request: the old retry must not resend stale operations.
    setAdd({ ...add, picked, error: null, retry: undefined });
  }

  async function saveCuisines(cuisineIds: readonly string[]) {
    if (pending.current) return;
    pending.current = true;
    setEditing({ busy: true, error: null });
    let result: SavePreferencesResult | 'failed';
    try {
      result = await props.savePreferences(cuisineIds);
    } catch {
      result = 'failed';
    }
    pending.current = false;
    if (result !== 'saved') {
      // The sheet stays open with the edited choice, so retrying is one tap (07-perfil.html).
      setEditing({ busy: false, error: result === 'unavailable' ? 'offline' : 'failed' });
      return;
    }
    // Only `preferences` is touched: anything else on the profile keeps its latest value.
    setLoad((current) =>
      current.kind === 'ready'
        ? { kind: 'ready', profile: { ...current.profile, preferences: cuisineIds } }
        : current,
    );
    setEditing(null);
    showToast(PROFILE_COPY.cuisinesSaved);
  }

  const lastRemaining = profile.restrictions.length === 1;
  // The sheets stay mounted and slide out after their state is cleared: keep drawing the last
  // content meanwhile, so the title never reads "Remover ?" and Salvar never greys out mid-slide.
  if (remove) lastRemove.current = remove;
  if (add) lastAdd.current = add;
  const shownRemove = remove ?? lastRemove.current;
  const shownAdd = add ?? lastAdd.current;

  return (
    <SafeAreaView style={styles.screen}>
      <View
        style={styles.screen}
        // The consent bubble stays until the next tap anywhere else (WCAG 1.4.13).
        onTouchStart={() => {
          if (badgeTouch.current) badgeTouch.current = false;
          else if (tipOpen) setTipOpen(false);
        }}
      >
        <Header titleRef={titleRef} />
        <ScrollView contentContainerStyle={styles.content}>
          <AccountCard lastSyncAt={profile.lastSyncAt} />
          <RestrictionsCard
            restrictions={profile.restrictions}
            consentAt={profile.consentAt}
            titleRef={restrictionsTitleRef}
            addRef={addRef}
            removeRef={(code, node) => {
              if (node) removeRefs.current.set(code, node);
              else removeRefs.current.delete(code);
            }}
            onAdd={() => {
              openSheet(hasRestrictions ? addRef.current : restrictionsTitleRef.current);
              setAdd(EMPTY_ADD);
            }}
            onRemove={(code) => {
              openSheet(removeRefs.current.get(code) ?? null);
              setRemove({ code, busy: false, error: null });
            }}
            tipOpen={tipOpen}
            onToggleTip={() => setTipOpen((open) => !open)}
            onBadgeTouch={() => (badgeTouch.current = true)}
          />
          <CuisinesCard
            cuisines={cuisines}
            preferences={profile.preferences}
            editRef={editRef}
            onEdit={() => {
              openSheet(editRef.current);
              setEditing({ busy: false, error: null });
            }}
          />
          {props.onOpenReminders ? (
            <RemindersCard summary={props.reminderSummary ?? null} onOpen={props.onOpenReminders} />
          ) : null}
        </ScrollView>

        {toast ? (
          <View style={styles.toast}>
            <Toast message={toast} />
          </View>
        ) : null}
      </View>

      <RemoveRestrictionSheet
        visible={remove !== null}
        name={shownRemove ? nameOf(shownRemove.code) : ''}
        isLast={lastRemaining}
        busy={shownRemove?.busy ?? false}
        error={shownRemove?.error ?? null}
        returnFocusTo={returnFocus}
        onConfirm={() => void confirmRemove()}
        onCancel={() => setRemove(null)}
      />

      <AddRestrictionSheet
        visible={add !== null}
        active={profile.restrictions.filter(isAllergenCode)}
        picked={shownAdd.picked}
        needsConsent={!hasRestrictions}
        consent={shownAdd.consent}
        consentInvalid={shownAdd.consentInvalid}
        attempt={shownAdd.attempt}
        busy={shownAdd.busy}
        error={shownAdd.error}
        returnFocusTo={returnFocus}
        onToggle={toggleAddCode}
        onConsentChange={(consent) => add && setAdd({ ...add, consent, consentInvalid: false })}
        onSave={() => void saveAdd()}
        onCancel={() => setAdd(null)}
      />

      {/* Mounted only while open: each opening starts from the saved choice. */}
      {editing ? (
        <CuisinesSheet
          cuisines={cuisines}
          saved={profile.preferences}
          busy={editing.busy}
          error={editing.error}
          returnFocusTo={returnFocus}
          onSave={(ids) => void saveCuisines(ids)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function Header({ titleRef }: { readonly titleRef: RefObject<Text> }) {
  return (
    <View style={styles.header}>
      <Text style={styles.overline}>{PROFILE_COPY.overline}</Text>
      <Text ref={titleRef} style={styles.title} accessibilityRole="header">
        {PROFILE_COPY.title}
      </Text>
    </View>
  );
}

function isAllergenCode(code: string): code is AllergenCode {
  return (ALLERGEN_CODES as readonly string[]).includes(code);
}

// The server only accepts the controlled codes (A7), but a newer catalog could send one this
// build does not know yet: show the raw code rather than crash.
function nameOf(code: string): string {
  return isAllergenCode(code) ? ALLERGEN_LABELS[code].name : code;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  title: { ...typography.title, color: colors.textPrimary },
  content: { gap: spacing.md, padding: spacing.md, paddingBottom: spacing.xxl },
  fill: { flexGrow: 1 },
  skeleton: { gap: spacing.md },
  toast: { position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm },
});
