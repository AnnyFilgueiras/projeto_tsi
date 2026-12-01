import { type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../../shared/theme';
import { Button, ModalSheet, announce, focusAccessibility } from '../../../shared/ui';
import type { AddRoutineItem, AddRoutineItemRetry } from '../domain/add-routine-item';
import type { CreatePlan, CreatePlanRetry } from '../domain/create-plan';
import type { RemoveRoutineItem, RemoveRoutineItemRetry } from '../domain/remove-routine-item';
import type {
  RescheduleRoutineItem,
  RescheduleRoutineItemRetry,
} from '../domain/reschedule-routine-item';
import type {
  PlanCandidate,
  PlanPeriod,
  RoutineItemView,
  RoutinePlanView,
} from '../domain/routine-types';
import {
  addCalendarDays,
  dayReferenceLabel,
  listPendingItems,
  listPlanDays,
  listStartDateOptions,
  longDateLabel,
} from '../domain/weekly-plan-model';
import {
  AddDishBody,
  CreatePlanBody,
  type InlineNotice,
  PlanItemRow,
  RescheduleBody,
} from './PlanSheetViews';
import { PLAN_COPY } from './copy';

export type SheetEntry =
  | { readonly kind: 'create' }
  | { readonly kind: 'day'; readonly iso: string }
  | { readonly kind: 'pending' };

type SheetMode =
  | { readonly kind: 'create'; readonly period: PlanPeriod; readonly startDate: string }
  | { readonly kind: 'day'; readonly iso: string }
  | { readonly kind: 'pending' }
  | {
      readonly kind: 'add';
      readonly returnTo: 'day';
      readonly returnDay: string;
      readonly dishId: string | null;
      readonly day: string | null;
    }
  | {
      readonly kind: 'move';
      readonly returnTo: 'day' | 'pending';
      readonly returnDay: string | null;
      readonly itemId: string;
      readonly targetDay: string | null;
    };

export interface PlanSheetProps {
  readonly entry: SheetEntry | null;
  readonly plan: RoutinePlanView | null;
  readonly candidates: readonly PlanCandidate[];
  readonly todayIso: string;
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onRedirectReturnFocusToFirstDay: () => void;
  readonly onUpdateReturnFocusKey: (key: string) => void;
  readonly onClose: () => void;
  readonly onReload: () => Promise<RoutinePlanView | null>;
  readonly onToast: (message: string) => void;
  readonly actions: {
    readonly createPlan: CreatePlan;
    readonly addItem: AddRoutineItem;
    readonly rescheduleItem: RescheduleRoutineItem;
    readonly removeItem: RemoveRoutineItem;
  };
}

export function PlanSheet({
  entry,
  plan,
  candidates,
  todayIso,
  returnFocusTo,
  onRedirectReturnFocusToFirstDay,
  onUpdateReturnFocusKey,
  onClose,
  onReload,
  onToast,
  actions,
}: PlanSheetProps) {
  const [mode, setMode] = useState<SheetMode | null>(null);
  const [busy, setBusy] = useState<'create' | 'add' | 'move' | 'remove' | null>(null);
  const [notice, setNotice] = useState<InlineNotice | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removeNotice, setRemoveNotice] = useState<InlineNotice | null>(null);

  // Idempotent retry tokens preserved across offline failures (ADR-008 Stage 1).
  const createRetry = useRef<CreatePlanRetry | undefined>(undefined);
  const addRetry = useRef<AddRoutineItemRetry | undefined>(undefined);
  const moveRetry = useRef<RescheduleRoutineItemRetry | undefined>(undefined);
  const removeRetry = useRef<RemoveRoutineItemRetry | undefined>(undefined);
  const primaryActionRef = useRef<View>(null);

  useEffect(() => {
    if (!entry) {
      setMode(null);
      setBusy(null);
      setNotice(null);
      setConfirmRemoveId(null);
      setRemoveNotice(null);
      createRetry.current = undefined;
      addRetry.current = undefined;
      moveRetry.current = undefined;
      removeRetry.current = undefined;
      return;
    }
    setBusy(null);
    setNotice(null);
    setConfirmRemoveId(null);
    setRemoveNotice(null);
    createRetry.current = undefined;
    addRetry.current = undefined;
    moveRetry.current = undefined;
    removeRetry.current = undefined;

    if (entry.kind === 'create') {
      setMode({ kind: 'create', period: 'week', startDate: todayIso });
    } else if (entry.kind === 'day') {
      setMode({ kind: 'day', iso: entry.iso });
    } else {
      setMode({ kind: 'pending' });
    }
  }, [entry, todayIso]);

  useEffect(() => {
    if (notice) {
      announce(notice.kind === 'offline' ? PLAN_COPY.offlineMessage : notice.text);
      return focusAccessibility(primaryActionRef);
    }
    return undefined;
  }, [notice]);

  if (!entry || !mode) return null;

  const planDays = plan ? listPlanDays(plan, todayIso) : [];
  const tomorrowIso = addCalendarDays(todayIso, 1);

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const handleCreate = async () => {
    if (mode.kind !== 'create' || busy) return;
    setBusy('create');
    setNotice(null);
    try {
      const result = await actions.createPlan({
        period: mode.period,
        startDate: mode.startDate,
        retry: createRetry.current,
      });
      if (result.status === 'offline') {
        createRetry.current = result.retry;
        setNotice({ kind: 'offline' });
        return;
      }
      if (result.status === 'rejected') {
        createRetry.current = undefined;
        setNotice({
          kind: 'message',
          text: result.problem?.detail || PLAN_COPY.overlapError,
        });
        return;
      }
      if (result.status === 'failed') {
        createRetry.current = undefined;
        setNotice({ kind: 'message', text: PLAN_COPY.genericError });
        return;
      }
      createRetry.current = undefined;
      await onReload();
      onRedirectReturnFocusToFirstDay();
      onClose();
      onToast(PLAN_COPY.createdToast);
    } catch {
      setNotice({ kind: 'message', text: PLAN_COPY.genericError });
    } finally {
      setBusy(null);
    }
  };

  const handleAdd = async () => {
    if (mode.kind !== 'add' || !plan || !mode.dishId || !mode.day || busy) return;
    setBusy('add');
    setNotice(null);
    try {
      const result = await actions.addItem({
        planId: plan.id,
        dishId: mode.dishId,
        prepDate: mode.day,
        retry: addRetry.current,
      });
      if (result.status === 'offline') {
        addRetry.current = result.retry;
        setNotice({ kind: 'offline' });
        return;
      }
      if (result.status === 'rejected') {
        addRetry.current = undefined;
        setNotice({
          kind: 'message',
          text: result.problem?.detail || PLAN_COPY.genericError,
        });
        return;
      }
      if (result.status === 'failed') {
        addRetry.current = undefined;
        setNotice({ kind: 'message', text: PLAN_COPY.genericError });
        return;
      }
      addRetry.current = undefined;
      await onReload();
      onUpdateReturnFocusKey(`day:${mode.day}`);
      setMode({ kind: 'day', iso: mode.day });
      onToast(PLAN_COPY.addedToast(dayReferenceLabel(mode.day, todayIso)));
    } catch {
      setNotice({ kind: 'message', text: PLAN_COPY.genericError });
    } finally {
      setBusy(null);
    }
  };

  const handleMove = async () => {
    if (mode.kind !== 'move' || !mode.targetDay || busy) return;
    setBusy('move');
    setNotice(null);
    try {
      const result = await actions.rescheduleItem({
        itemId: mode.itemId,
        newDate: mode.targetDay,
        retry: moveRetry.current,
      });
      if (result.status === 'offline') {
        moveRetry.current = result.retry;
        setNotice({ kind: 'offline' });
        return;
      }
      if (result.status === 'rejected') {
        moveRetry.current = undefined;
        setNotice({
          kind: 'message',
          text: result.problem?.detail || PLAN_COPY.genericError,
        });
        return;
      }
      moveRetry.current = undefined;
      const updated = await onReload();
      const message = PLAN_COPY.movedToast(dayReferenceLabel(mode.targetDay, todayIso));
      if (mode.returnTo === 'pending') {
        const remaining = updated ? listPendingItems(updated, todayIso) : [];
        if (remaining.length === 0) {
          onRedirectReturnFocusToFirstDay();
          onClose();
          onToast(message);
          return;
        }
        setMode({ kind: 'pending' });
      } else {
        setMode({ kind: 'day', iso: mode.returnDay ?? mode.targetDay });
      }
      onToast(message);
    } catch {
      setNotice({ kind: 'message', text: PLAN_COPY.genericError });
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async (item: RoutineItemView) => {
    if (busy) return;
    setBusy('remove');
    setRemoveNotice(null);
    try {
      const result = await actions.removeItem({
        itemId: item.id,
        retry: removeRetry.current,
      });
      if (result.status === 'offline') {
        removeRetry.current = result.retry;
        setRemoveNotice({ kind: 'offline' });
        announce(PLAN_COPY.offlineMessage);
        return;
      }
      if (result.status === 'rejected') {
        removeRetry.current = undefined;
        const text = result.problem?.detail || PLAN_COPY.genericError;
        setRemoveNotice({ kind: 'message', text });
        announce(text);
        return;
      }
      removeRetry.current = undefined;
      setConfirmRemoveId(null);
      const updated = await onReload();
      if (mode.kind === 'pending') {
        const remaining = updated ? listPendingItems(updated, todayIso) : [];
        if (remaining.length === 0) {
          onRedirectReturnFocusToFirstDay();
          onClose();
          onToast(PLAN_COPY.removedToast);
          return;
        }
      }
      onToast(PLAN_COPY.removedToast);
    } catch {
      setRemoveNotice({ kind: 'message', text: PLAN_COPY.genericError });
      announce(PLAN_COPY.genericError);
    } finally {
      setBusy(null);
    }
  };

  const renderRows = (items: readonly RoutineItemView[], showDate: boolean) => (
    <View style={styles.rows}>
      {items.map((item) => (
        <PlanItemRow
          key={item.id}
          item={item}
          showDate={showDate}
          confirming={confirmRemoveId === item.id}
          removing={busy === 'remove' && confirmRemoveId === item.id}
          removeNotice={confirmRemoveId === item.id ? removeNotice : null}
          onStartReschedule={() => {
            setConfirmRemoveId(null);
            setRemoveNotice(null);
            setNotice(null);
            moveRetry.current = undefined;
            setMode({
              kind: 'move',
              returnTo: mode.kind === 'pending' ? 'pending' : 'day',
              returnDay: mode.kind === 'day' ? mode.iso : null,
              itemId: item.id,
              targetDay: null,
            });
          }}
          onRequestRemove={() => {
            setConfirmRemoveId(item.id);
            setRemoveNotice(null);
            removeRetry.current = undefined;
          }}
          onCancelRemove={() => {
            setConfirmRemoveId(null);
            setRemoveNotice(null);
            removeRetry.current = undefined;
          }}
          onConfirmRemove={() => void handleRemove(item)}
        />
      ))}
    </View>
  );

  if (mode.kind === 'create') {
    return (
      <ModalSheet
        visible
        onClose={handleClose}
        title={PLAN_COPY.createTitle}
        focusKey="create"
        returnFocusTo={returnFocusTo}
        testID="weekly-plan-sheet"
        footer={
          <View ref={primaryActionRef} collapsable={false}>
            <Button
              label={PLAN_COPY.createButton}
              loadingLabel={busy === 'create' ? PLAN_COPY.creating : undefined}
              onPress={() => void handleCreate()}
            />
          </View>
        }
      >
        <CreatePlanBody
          period={mode.period}
          startDate={mode.startDate}
          startOptions={listStartDateOptions(todayIso)}
          todayIso={todayIso}
          notice={notice}
          onChangePeriod={(period) => {
            createRetry.current = undefined;
            setNotice(null);
            setMode({ ...mode, period });
          }}
          onSelectStart={(startDate) => {
            createRetry.current = undefined;
            setNotice(null);
            setMode({ ...mode, startDate });
          }}
        />
      </ModalSheet>
    );
  }

  if (!plan) return null;

  if (mode.kind === 'day') {
    const dayItems = plan.items.filter((item) => item.prepDate === mode.iso);
    const overline =
      mode.iso === todayIso
        ? PLAN_COPY.todayTag
        : mode.iso === tomorrowIso
          ? PLAN_COPY.tomorrowTag
          : undefined;

    return (
      <ModalSheet
        visible
        onClose={handleClose}
        overline={overline}
        title={longDateLabel(mode.iso)}
        focusKey={`day:${mode.iso}`}
        returnFocusTo={returnFocusTo}
        testID="weekly-plan-sheet"
        footer={
          <Button
            label={PLAN_COPY.addDish}
            icon="plus"
            onPress={() => {
              setConfirmRemoveId(null);
              setRemoveNotice(null);
              setNotice(null);
              addRetry.current = undefined;
              setMode({
                kind: 'add',
                returnTo: 'day',
                returnDay: mode.iso,
                dishId: null,
                day: mode.iso,
              });
            }}
          />
        }
      >
        {dayItems.length > 0 ? (
          renderRows(dayItems, false)
        ) : (
          <Text style={styles.subText}>{PLAN_COPY.nothingPlanned}</Text>
        )}
      </ModalSheet>
    );
  }

  if (mode.kind === 'pending') {
    const pendingItems = listPendingItems(plan, todayIso);
    return (
      <ModalSheet
        visible
        onClose={handleClose}
        title={PLAN_COPY.pendingLabel}
        focusKey="pending"
        returnFocusTo={returnFocusTo}
        testID="weekly-plan-sheet"
      >
        <Text style={styles.subText}>{PLAN_COPY.pendingSubtitle}</Text>
        {renderRows(pendingItems, true)}
      </ModalSheet>
    );
  }

  if (mode.kind === 'add') {
    const canSubmit = mode.dishId !== null && mode.day !== null;
    return (
      <ModalSheet
        visible
        onClose={handleClose}
        onBack={
          busy
            ? undefined
            : () => {
                setNotice(null);
                addRetry.current = undefined;
                setMode({ kind: 'day', iso: mode.returnDay });
              }
        }
        title={PLAN_COPY.addTitle}
        focusKey="add"
        returnFocusTo={returnFocusTo}
        testID="weekly-plan-sheet"
        footer={
          <View ref={primaryActionRef} collapsable={false}>
            <Button
              label={PLAN_COPY.addButton}
              disabled={!canSubmit}
              loadingLabel={busy === 'add' ? PLAN_COPY.adding : undefined}
              onPress={() => void handleAdd()}
            />
          </View>
        }
      >
        <AddDishBody
          plan={plan}
          candidates={candidates}
          selectedDishId={mode.dishId}
          selectedDay={mode.day}
          planDays={planDays}
          todayIso={todayIso}
          notice={notice}
          onSelectDish={(dishId) => {
            addRetry.current = undefined;
            setNotice(null);
            setMode({ ...mode, dishId });
          }}
          onSelectDay={(day) => {
            addRetry.current = undefined;
            setNotice(null);
            setMode({ ...mode, day });
          }}
        />
      </ModalSheet>
    );
  }

  const movingItem = plan.items.find((item) => item.id === mode.itemId);
  if (!movingItem) return null;

  return (
    <ModalSheet
      visible
      onClose={handleClose}
      onBack={
        busy
          ? undefined
          : () => {
              setNotice(null);
              moveRetry.current = undefined;
              setMode(
                mode.returnTo === 'pending'
                  ? { kind: 'pending' }
                  : { kind: 'day', iso: mode.returnDay ?? movingItem.prepDate },
              );
            }
      }
      title={PLAN_COPY.rescheduleTitle}
      focusKey={`move:${mode.itemId}`}
      returnFocusTo={returnFocusTo}
      testID="weekly-plan-sheet"
      footer={
        <View ref={primaryActionRef} collapsable={false}>
          <Button
            label={PLAN_COPY.moveButton}
            disabled={mode.targetDay === null}
            loadingLabel={busy === 'move' ? PLAN_COPY.moving : undefined}
            onPress={() => void handleMove()}
          />
        </View>
      }
    >
      <RescheduleBody
        item={movingItem}
        planDays={planDays}
        selectedDay={mode.targetDay}
        todayIso={todayIso}
        notice={notice}
        onSelectDay={(targetDay) => {
          moveRetry.current = undefined;
          setNotice(null);
          setMode({ ...mode, targetDay });
        }}
      />
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  rows: {
    gap: spacing.sm,
  },
  subText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
