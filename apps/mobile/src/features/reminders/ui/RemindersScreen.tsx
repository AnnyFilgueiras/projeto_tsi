import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../shared/theme';
import {
  Button,
  ConfirmDialog,
  Icon,
  Pot,
  SelectableRow,
  Skeleton,
  Toast,
  Topbar,
  focusAccessibility,
} from '../../../shared/ui';
import type { ReminderMoment } from '../domain/reminder-scheduler';
import type { ReminderChoice, SetReminders, SetRemindersRetry } from '../domain/set-reminders';
import { REMINDERS_COPY } from './copy';

/** One attempt to leave the screen (topbar back, gesture or Android back). */
export interface LeaveAttempt {
  /** Keeps the user on the screen. */
  preventDefault(): void;
  /** Leaves after all, once the user chose "Descartar". */
  proceed(): void;
}

export interface RemindersScreenProps {
  /** Saved settings from the local copy (`profile_local.reminders`, owned by `profile`). */
  readonly readSettings: () => Promise<ReminderChoice>;
  readonly save: SetReminders;
  /** Reschedules from the saved settings; never throws. */
  readonly sync: () => Promise<unknown>;
  readonly hasPermission: () => Promise<boolean>;
  /** Shows the system prompt when Android still allows it; resolves to whether it is granted. */
  readonly requestPermission: () => Promise<boolean>;
  /** The app's notification settings in Android. */
  readonly openSettings: () => void;
  /** Topbar back: the owner navigates, which goes through `subscribeLeave` like any other exit. */
  readonly onBack: () => void;
  /** Every way out of the screen; returns the unsubscribe function. */
  readonly subscribeLeave: (listener: (attempt: LeaveAttempt) => void) => () => void;
  /** Fires when the screen loses focus (e.g. switching tabs), to dismiss any open discard dialog. */
  readonly subscribeBlur?: (listener: () => void) => () => void;
}

type SaveError = keyof typeof REMINDERS_COPY.errors;

const MOMENTS: readonly ReminderMoment[] = ['on_day', 'day_before', 'two_days_before'];
const TOAST_MS = 4000;
const BELL = 40;
/** Used when the local copy cannot be read: the contract defaults, turned off (ADR-009). */
const FALLBACK: ReminderChoice = { active: false, frequency: ['on_day'], time: '09:00' };

/**
 * Reminders screen (US08, ADR-009; ux-onda1b §2, 09-lembretes.html), stacked over the Profile.
 * Changes stay on the screen and go out in one `reminders.set` on "Salvar", because saving is an
 * online operation (ADR-008 Stage 1): one call for the whole configuration, one place for the error.
 */
export function RemindersScreen(props: RemindersScreenProps) {
  const { readSettings, hasPermission, subscribeLeave, subscribeBlur } = props;
  const [saved, setSaved] = useState<ReminderChoice | null>(null);
  const [draft, setDraft] = useState<ReminderChoice>(FALLBACK);
  const [granted, setGranted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SaveError | null>(null);
  const [picking, setPicking] = useState(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Resumes an offline save with the same opId; dropped as soon as the draft changes.
  const retry = useRef<SetRemindersRetry | undefined>(undefined);
  // State only disables a control on the next render; refs block a double tap right away.
  const pending = useRef(false);
  const asking = useRef(false);
  const left = useRef(false);
  const dirty = saved !== null && !sameChoice(saved, draft);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const leavingRef = useRef(false);
  leavingRef.current = leaving !== null;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const titleRef = useRef<Text>(null);
  const switchRef = useRef<View>(null);
  const timeRef = useRef<View>(null);
  const saveRef = useRef<View>(null);

  useEffect(() => {
    let active = true;
    readSettings()
      .catch(() => FALLBACK)
      .then((settings) => {
        if (!active) return;
        setSaved(settings);
        setDraft(settings);
      });
    return () => {
      active = false;
    };
  }, [readSettings]);

  // Read on arrival and on every return to the foreground: the user may have granted it in the
  // system settings meanwhile. The app-wide foreground sync reschedules (ux-onda1b §2.3).
  const checkPermission = useCallback(() => {
    hasPermission()
      .then(setGranted)
      .catch(() => setGranted(false));
  }, [hasPermission]);
  useEffect(() => {
    checkPermission();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') checkPermission();
    });
    return () => subscription.remove();
  }, [checkPermission]);

  // Arriving puts the reader on the title, read as a header (WCAG 2.4.2).
  useEffect(() => focusAccessibility(titleRef), []);

  // Unsaved change → "Descartar alterações?" for every exit (WCAG 2.1.2: never a trap).
  useEffect(
    () =>
      subscribeLeave((attempt) => {
        if (left.current || !dirtyRef.current) return;
        attempt.preventDefault();
        // Android back (or a second tap on the active tab) on the open dialog means "Continuar
        // editando", returning reader focus to the screen title.
        if (leavingRef.current) {
          setLeaving(null);
          focusAccessibility(titleRef);
          return;
        }
        setLeaving(() => () => attempt.proceed());
      }),
    [subscribeLeave],
  );

  useEffect(() => subscribeBlur?.(() => setLeaving(null)), [subscribeBlur]);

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

  function edit(next: ReminderChoice) {
    retry.current = undefined;
    setError(null);
    setDraft(next);
  }

  async function toggle() {
    if (busy || asking.current) return;
    if (draft.active) {
      edit({ ...draft, active: false });
      return;
    }
    // ADR-009 §6: the system prompt shows now, when the user turns reminders on, never on opening
    // the screen or the app. Denied still turns them on: the preference belongs to the user.
    asking.current = true;
    let allowed = false;
    try {
      allowed = await props.requestPermission();
    } catch {
      allowed = false;
    }
    asking.current = false;
    setGranted(allowed);
    edit({ ...draft, active: true });
  }

  function toggleMoment(moment: ReminderMoment) {
    const frequency = draft.frequency.includes(moment)
      ? draft.frequency.filter((item) => item !== moment)
      : MOMENTS.filter((item) => item === moment || draft.frequency.includes(item));
    if (frequency.length === 0) return;
    edit({ ...draft, frequency });
  }

  function pickTime(event: DateTimePickerEvent, date?: Date) {
    // Close first: Android calls back again if the picker is still mounted on the next render.
    setPicking(false);
    if (event.type === 'set' && date) edit({ ...draft, time: formatTime(date) });
    focusAccessibility(timeRef);
  }

  async function submit() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    const settings = draft;
    let failure: SaveError | null = null;
    try {
      const result = await props.save({ settings, retry: retry.current });
      if (result.status === 'unavailable') {
        retry.current = result.retry;
        failure = 'offline';
      } else {
        retry.current = undefined;
        if (result.status === 'rejected') failure = 'failed';
      }
    } catch {
      failure = 'failed';
    }
    pending.current = false;
    setBusy(false);
    if (failure) {
      setError(failure);
      // The note is announced as an alert; the reader then lands on "Tentar novamente".
      focusAccessibility(saveRef);
      return;
    }
    setSaved(settings);
    // Cancels the pending notifications and schedules the next 14 days from the new settings.
    void props.sync();
    showToast(settings.active ? REMINDERS_COPY.saved : REMINDERS_COPY.turnedOff);
    focusAccessibility(titleRef);
  }

  function keepEditing() {
    setLeaving(null);
    focusAccessibility(titleRef);
  }

  const covered = leaving !== null;
  const showFooter = dirty || error !== null;
  const onlyOne = draft.frequency.length === 1;

  return (
    <SafeAreaView style={styles.screen}>
      <View
        style={styles.screen}
        // While the dialog is up, the reader must not wander back into the screen behind it.
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={covered}
      >
        <Topbar
          title={REMINDERS_COPY.title}
          leading="back"
          onLeadingPress={props.onBack}
          titleRef={titleRef}
        />
        {saved === null ? (
          <View
            style={styles.content}
            accessible
            accessibilityLabel={REMINDERS_COPY.loading}
            accessibilityState={{ busy: true }}
            testID="reminders-loading"
          >
            <Skeleton height={touchTarget.comfortable + spacing.xl} radius="md" />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.card}>
              <Pressable
                ref={switchRef}
                onPress={() => void toggle()}
                accessibilityRole="switch"
                accessibilityLabel={REMINDERS_COPY.toggle}
                accessibilityState={{ checked: draft.active, disabled: busy }}
                style={({ pressed }) => [styles.switchRow, pressed && styles.pressed]}
                testID="reminders-switch"
              >
                <BellBadge />
                <Text style={styles.switchLabel}>{REMINDERS_COPY.toggle}</Text>
                {/* The whole row is the switch for TalkBack; the native one is only drawn. */}
                <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Switch
                    value={draft.active}
                    onValueChange={() => void toggle()}
                    disabled={busy}
                    trackColor={{ false: colors.surfaceAlt, true: colors.primary }}
                    thumbColor={draft.active ? colors.onPrimary : colors.control}
                  />
                </View>
              </Pressable>
              {draft.active && granted === false ? (
                <View style={styles.denied} testID="reminders-denied">
                  <View style={styles.deniedText} accessible>
                    <Icon name="bell-off" size={20} color={colors.danger} />
                    <Text style={styles.deniedMessage}>{REMINDERS_COPY.denied}</Text>
                  </View>
                  <Button
                    label={REMINDERS_COPY.openSettings}
                    variant="secondary"
                    size="sm"
                    onPress={props.openSettings}
                  />
                </View>
              ) : null}
            </View>

            {draft.active ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle} accessibilityRole="header">
                  {REMINDERS_COPY.when}
                </Text>
                <View style={styles.moments}>
                  {MOMENTS.map((moment) => {
                    const checked = draft.frequency.includes(moment);
                    // At least one moment stays checked: the last one is locked (ux-onda1b §2.2).
                    const locked = checked && onlyOne;
                    return (
                      <SelectableRow
                        key={moment}
                        title={REMINDERS_COPY.moments[moment]}
                        selected={checked}
                        disabled={locked || busy}
                        accessibilityHint={locked ? REMINDERS_COPY.lastMomentHint : undefined}
                        layout="row"
                        onSurface
                        onPress={() => toggleMoment(moment)}
                        testID={`moment-${moment}`}
                      />
                    );
                  })}
                </View>
                <View style={styles.separator} />
                <Pressable
                  ref={timeRef}
                  onPress={() => setPicking(true)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={REMINDERS_COPY.timeLabel(draft.time)}
                  style={({ pressed }) => [styles.timeRow, pressed && styles.pressed]}
                  testID="reminders-time"
                >
                  <Text style={styles.timeName}>{REMINDERS_COPY.time}</Text>
                  <Text style={styles.timeValue}>{draft.time}</Text>
                  <Icon name="chevron-right" size={20} color={colors.primary} />
                </Pressable>
              </View>
            ) : null}
          </ScrollView>
        )}

        {showFooter ? (
          <View style={styles.footer}>
            {error && !busy ? <ErrorNote error={error} /> : null}
            <Button
              label={error ? REMINDERS_COPY.retry : REMINDERS_COPY.save}
              loadingLabel={busy ? REMINDERS_COPY.saving : undefined}
              size="lg"
              onPress={() => void submit()}
              buttonRef={saveRef}
              testID="reminders-save"
            />
          </View>
        ) : null}

        {toast ? (
          <View style={styles.toast}>
            <Toast message={toast} />
          </View>
        ) : null}
      </View>

      {picking ? (
        <DateTimePicker
          mode="time"
          is24Hour
          value={dateAt(draft.time)}
          onChange={pickTime}
          testID="reminders-time-picker"
        />
      ) : null}

      {leaving ? (
        <ConfirmDialog title={REMINDERS_COPY.discardTitle} onDismiss={keepEditing}>
          <Button
            label={REMINDERS_COPY.discard}
            variant="dangerFilled"
            size="lg"
            onPress={() => {
              left.current = true;
              setLeaving(null);
              leaving();
            }}
          />
          <Button
            label={REMINDERS_COPY.keepEditing}
            variant="secondary"
            size="lg"
            onPress={keepEditing}
          />
        </ConfirmDialog>
      ) : null}
    </SafeAreaView>
  );
}

function BellBadge() {
  return (
    <View style={styles.bell}>
      <Icon name="bell" size={22} color={colors.primary} />
    </View>
  );
}

/** "PANELA QUEIMADA" is only a label; the direct sentence carries the meaning (H2). */
function ErrorNote({ error }: { readonly error: SaveError }) {
  const message = REMINDERS_COPY.errors[error];
  return (
    <View
      style={styles.note}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      accessibilityLabel={message}
      testID="reminders-error"
    >
      <Pot state="burnt" size="mini" />
      <View style={styles.noteText}>
        <Text style={styles.noteOverline}>{REMINDERS_COPY.burnt}</Text>
        <Text style={styles.noteMessage}>{message}</Text>
      </View>
    </View>
  );
}

function sameChoice(a: ReminderChoice, b: ReminderChoice): boolean {
  return (
    a.active === b.active &&
    a.time === b.time &&
    a.frequency.length === b.frequency.length &&
    a.frequency.every((moment) => b.frequency.includes(moment))
  );
}

/** Today at the given local `HH:MM`; only the hour and minute matter to the picker. */
function dateAt(time: string): Date {
  const [hours = 9, minutes = 0] = time.split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

function formatTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: spacing.md, padding: spacing.md, paddingBottom: spacing.xxl },
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardTitle: { ...typography.subtitle, ...fontWeight.bold, color: colors.textPrimary },
  pressed: { opacity: 0.85 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md - spacing.xs,
    minHeight: touchTarget.comfortable,
  },
  bell: {
    width: BELL,
    height: BELL,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  switchLabel: { ...typography.body, ...fontWeight.bold, flex: 1, color: colors.textPrimary },
  denied: {
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.md - spacing.xs,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
  },
  deniedText: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  deniedMessage: { ...typography.caption, ...fontWeight.bold, flex: 1, color: colors.textPrimary },
  moments: { gap: spacing.sm - spacing.xxs },
  separator: { height: borderWidth.divider, backgroundColor: colors.border },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md - spacing.xs,
    minHeight: touchTarget.comfortable,
    paddingHorizontal: spacing.md - spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  timeName: { ...typography.body, ...fontWeight.bold, flex: 1, color: colors.textPrimary },
  timeValue: { ...typography.title, color: colors.primary, fontVariant: ['tabular-nums'] },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md - spacing.xs,
    paddingBottom: spacing.md,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  noteText: { flex: 1, gap: spacing.xxs },
  noteOverline: { ...typography.overline, color: colors.danger },
  noteMessage: { ...typography.caption, color: colors.textPrimary },
  toast: { position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm },
});
