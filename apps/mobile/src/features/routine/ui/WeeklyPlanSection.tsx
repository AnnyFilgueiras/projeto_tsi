import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '../../../shared/theme';
import { Toast, announce } from '../../../shared/ui';
import type { AddRoutineItem } from '../domain/add-routine-item';
import type { CreatePlan } from '../domain/create-plan';
import type { LoadCurrentPlan } from '../domain/load-current-plan';
import { toLocalIsoDate } from '../domain/plan-dates';
import type { RemoveRoutineItem } from '../domain/remove-routine-item';
import type { RescheduleRoutineItem } from '../domain/reschedule-routine-item';
import type { PlanCandidate, RoutinePlanView } from '../domain/routine-types';
import { PlanSheet, type SheetEntry } from './PlanSheet';
import { PlanStrip } from './PlanStrip';

export interface WeeklyPlanRoutinePort {
  readonly loadCurrentPlan: LoadCurrentPlan;
  readonly listCandidates: () => Promise<readonly PlanCandidate[]>;
  readonly createPlan: CreatePlan;
  readonly addItem: AddRoutineItem;
  readonly rescheduleItem: RescheduleRoutineItem;
  readonly removeItem: RemoveRoutineItem;
}

export interface WeeklyPlanSectionProps {
  readonly routine: WeeklyPlanRoutinePort;
  /** Increments on tab focus (`useFocusEffect` in the route) so the local copy is re-read. */
  readonly refreshKey: number;
  /**
   * When true (Kitchen has 0 cooking dishes and 0 candidates), hides only the empty "Criar plano"
   * invite so the empty Kitchen state stays clean, while keeping any saved plan visible.
   */
  readonly hideEmptyInvite?: boolean;
  /** Clock override for deterministic tests; defaults to the device's local clock. */
  readonly now?: () => Date;
}

type PlanViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | {
      readonly kind: 'ready';
      readonly plan: RoutinePlanView | null;
      readonly candidates: readonly PlanCandidate[];
    };

const TOAST_MS = 2400;

export function WeeklyPlanSection({
  routine,
  refreshKey,
  hideEmptyInvite = false,
  now = () => new Date(),
}: WeeklyPlanSectionProps) {
  const [view, setView] = useState<PlanViewState>({ kind: 'loading' });
  const [sheetEntry, setSheetEntry] = useState<SheetEntry | null>(null);
  const [focusFirstDayOnClose, setFocusFirstDayOnClose] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const latestLoad = useRef(0);
  const openerRefs = useRef(new Map<string, View>());
  const returnFocusRef = useRef<View | null>(null);
  const firstDayRef = useRef<View | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const todayIso = toLocalIsoDate(now());

  const load = useCallback(
    async (showSkeleton = false): Promise<RoutinePlanView | null> => {
      const request = ++latestLoad.current;
      if (showSkeleton) setView({ kind: 'loading' });
      try {
        const [plan, candidates] = await Promise.all([
          routine.loadCurrentPlan(),
          routine.listCandidates(),
        ]);
        if (request === latestLoad.current) {
          setView({ kind: 'ready', plan, candidates });
        }
        return plan;
      } catch {
        if (request === latestLoad.current) {
          setView({ kind: 'error' });
        }
        return null;
      }
    },
    [routine],
  );

  useEffect(() => {
    void load(false);
  }, [load, refreshKey]);

  useEffect(
    () => () => {
      latestLoad.current += 1;
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const registerOpenerRef = useCallback((key: string, node: View | null) => {
    if (node) openerRefs.current.set(key, node);
    else openerRefs.current.delete(key);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    announce(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const openSheet = (entry: SheetEntry, openerKey: string) => {
    setFocusFirstDayOnClose(false);
    returnFocusRef.current = openerRefs.current.get(openerKey) ?? null;
    setSheetEntry(entry);
  };

  if (hideEmptyInvite && view.kind === 'ready' && view.plan === null) {
    return null;
  }

  return (
    <View style={styles.section}>
      <PlanStrip
        state={view.kind === 'ready' ? { kind: 'ready', plan: view.plan } : { kind: view.kind }}
        todayIso={todayIso}
        onRetryLoad={() => void load(true)}
        onCreatePlan={() => openSheet({ kind: 'create' }, 'create')}
        onOpenDay={(iso) => openSheet({ kind: 'day', iso }, `day:${iso}`)}
        onOpenPending={() => openSheet({ kind: 'pending' }, 'pending')}
        registerOpenerRef={registerOpenerRef}
        firstDayRef={firstDayRef}
      />

      {toast ? (
        <View style={styles.toastWrap} pointerEvents="none">
          <Toast message={toast} />
        </View>
      ) : null}

      <PlanSheet
        entry={sheetEntry}
        plan={view.kind === 'ready' ? view.plan : null}
        candidates={view.kind === 'ready' ? view.candidates : []}
        todayIso={todayIso}
        returnFocusTo={(focusFirstDayOnClose ? firstDayRef : returnFocusRef) as RefObject<unknown>}
        onRedirectReturnFocusToFirstDay={() => setFocusFirstDayOnClose(true)}
        onUpdateReturnFocusKey={(key) => {
          setFocusFirstDayOnClose(false);
          returnFocusRef.current = openerRefs.current.get(key) ?? returnFocusRef.current;
        }}
        onClose={() => setSheetEntry(null)}
        onReload={() => load(false)}
        onToast={showToast}
        actions={routine}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.xs,
  },
  toastWrap: {
    marginTop: spacing.xs,
  },
});
