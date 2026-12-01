import { useEffect, useRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  FieldLabel,
  Icon,
  Pot,
  SegmentedControl,
  focusAccessibility,
} from '../../../shared/ui';
import { computePlanEndDate } from '../domain/plan-dates';
import type {
  PlanCandidate,
  PlanPeriod,
  RoutineItemView,
  RoutinePlanView,
} from '../domain/routine-types';
import {
  dayNumber,
  findDishInPlan,
  longDateLabel,
  shortDayLabel,
  spokenDateLabel,
} from '../domain/weekly-plan-model';
import { PLAN_COPY } from './copy';

export type InlineNotice =
  { readonly kind: 'offline' } | { readonly kind: 'message'; readonly text: string };

const MINI_THUMB_SIZE = 44;
const CHIP_MIN_WIDTH = 58;
const CHIP_MIN_HEIGHT = 52;
const RADIO_SIZE = 22;
const RADIO_DOT_SIZE = 10;
const ROW_HIT_SLOP = { top: 4, bottom: 4, left: 4, right: 4 } as const;

const PERIOD_OPTIONS = [
  { key: 'week', label: PLAN_COPY.weekOption },
  { key: 'fortnight', label: PLAN_COPY.fortnightOption },
] as const;

export function PlanInlineAlert({ notice }: { readonly notice: InlineNotice }) {
  return (
    <View style={styles.inlineAlert} accessibilityRole="alert" testID="weekly-plan-inline-alert">
      <Pot state="burnt" size="mini" />
      <View style={styles.inlineAlertTexts}>
        {notice.kind === 'offline' ? (
          <>
            <Text style={styles.inlineAlertOverline}>{PLAN_COPY.offlineTitle}</Text>
            <Text style={styles.inlineAlertMessage}>{PLAN_COPY.offlineMessage}</Text>
          </>
        ) : (
          <Text style={styles.inlineAlertMessage}>{notice.text}</Text>
        )}
      </View>
    </View>
  );
}

export function DayChips({
  days,
  selected,
  todayIso,
  disabledIso,
  groupLabel,
  onSelect,
}: {
  readonly days: readonly string[];
  readonly selected: string | null;
  readonly todayIso: string;
  readonly disabledIso?: string;
  readonly groupLabel: string;
  readonly onSelect: (iso: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.chipsBleed}
      contentContainerStyle={styles.chipsContent}
      accessibilityRole="radiogroup"
      accessibilityLabel={groupLabel}
    >
      {days.map((iso) => {
        const isSelected = iso === selected;
        const isCurrent = iso === disabledIso;
        const label = `${spokenDateLabel(iso, todayIso)}${isCurrent ? PLAN_COPY.currentDaySuffix : ''}`;
        return (
          <Pressable
            key={iso}
            disabled={isCurrent}
            onPress={() => onSelect(iso)}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: isSelected, disabled: isCurrent }}
            style={({ pressed }) => [
              styles.chip,
              isSelected && styles.chipSelected,
              isCurrent && styles.chipDisabled,
              pressed && !isCurrent && styles.pressed,
            ]}
            testID={`plan-chip-${iso}`}
          >
            <Text style={[styles.chipWeekday, isSelected && styles.chipTextSelected]}>
              {shortDayLabel(iso, todayIso)}
            </Text>
            <Text style={[styles.chipDay, isSelected && styles.chipTextSelected]}>
              {dayNumber(iso)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function PlanMiniThumb({ photoUri }: { readonly photoUri?: string | null }) {
  if (photoUri) {
    return (
      <Image
        source={{ uri: photoUri }}
        style={styles.miniThumb}
        resizeMode="cover"
        accessible={false}
      />
    );
  }
  return (
    <View style={[styles.miniThumb, styles.miniThumbPlaceholder]} accessible={false}>
      <Icon name="dish-placeholder" size={22} color={colors.primary} />
    </View>
  );
}

export function PlanItemRow({
  item,
  showDate,
  confirming,
  removing,
  removeNotice,
  onStartReschedule,
  onRequestRemove,
  onCancelRemove,
  onConfirmRemove,
}: {
  readonly item: RoutineItemView;
  readonly showDate: boolean;
  readonly confirming: boolean;
  readonly removing: boolean;
  readonly removeNotice: InlineNotice | null;
  readonly onStartReschedule: () => void;
  readonly onRequestRemove: () => void;
  readonly onCancelRemove: () => void;
  readonly onConfirmRemove: () => void;
}) {
  const cancelRef = useRef<View>(null);
  const removeTriggerRef = useRef<View>(null);
  const removeConfirmRef = useRef<View>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    if (confirming && !wasConfirming.current) {
      wasConfirming.current = true;
      return focusAccessibility(cancelRef);
    }
    if (!confirming && wasConfirming.current) {
      wasConfirming.current = false;
      return focusAccessibility(removeTriggerRef);
    }
    return undefined;
  }, [confirming]);

  useEffect(() => {
    if (confirming && removeNotice) {
      return focusAccessibility(removeConfirmRef);
    }
    return undefined;
  }, [confirming, removeNotice]);

  const subtitle = showDate
    ? longDateLabel(item.prepDate)
    : item.status === 'completed'
      ? PLAN_COPY.cooked
      : null;

  return (
    <View style={styles.itemRow} testID={`plan-item-${item.id}`}>
      <View style={styles.itemTop}>
        <PlanMiniThumb photoUri={item.photoUri} />
        <View style={styles.itemTexts}>
          <Text style={styles.itemName}>{item.dishName}</Text>
          {subtitle ? <Text style={styles.itemSub}>{subtitle}</Text> : null}
        </View>
      </View>

      {item.status === 'completed' ? null : confirming ? (
        <View style={styles.confirmBlock}>
          <Text style={styles.confirmAsk}>{PLAN_COPY.removeConfirmTitle}</Text>
          {removeNotice ? <PlanInlineAlert notice={removeNotice} /> : null}
          <View style={styles.rowActions}>
            <View ref={cancelRef} collapsable={false} style={styles.actionWrap}>
              <Button
                label={PLAN_COPY.cancelAction}
                variant="secondary"
                size="sm"
                disabled={removing}
                onPress={onCancelRemove}
              />
            </View>
            <View ref={removeConfirmRef} collapsable={false} style={styles.actionWrap}>
              <Button
                label={PLAN_COPY.removeAction}
                accessibilityLabel={PLAN_COPY.removeConfirmA11y(item.dishName)}
                size="sm"
                loadingLabel={removing ? PLAN_COPY.removing : undefined}
                onPress={onConfirmRemove}
              />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.rowActions}>
          <View style={styles.actionWrap}>
            <Pressable
              onPress={onStartReschedule}
              hitSlop={ROW_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={PLAN_COPY.rescheduleA11y(item.dishName)}
              style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
            >
              <Text style={styles.rowButtonText}>{PLAN_COPY.rescheduleAction}</Text>
            </Pressable>
          </View>
          <View ref={removeTriggerRef} collapsable={false} style={styles.actionWrap}>
            <Pressable
              onPress={onRequestRemove}
              hitSlop={ROW_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={PLAN_COPY.removeA11y(item.dishName)}
              style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
            >
              <Text style={styles.rowButtonText}>{PLAN_COPY.removeAction}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

export function CreatePlanBody({
  period,
  startDate,
  startOptions,
  todayIso,
  notice,
  onChangePeriod,
  onSelectStart,
}: {
  readonly period: PlanPeriod;
  readonly startDate: string;
  readonly startOptions: readonly string[];
  readonly todayIso: string;
  readonly notice: InlineNotice | null;
  readonly onChangePeriod: (period: PlanPeriod) => void;
  readonly onSelectStart: (iso: string) => void;
}) {
  const endIso = computePlanEndDate(startDate, period);
  return (
    <>
      <FieldLabel label={PLAN_COPY.durationLabel} />
      <SegmentedControl
        options={PERIOD_OPTIONS}
        selectedKey={period}
        onChange={(key) => onChangePeriod(key as PlanPeriod)}
        accessibilityLabel={PLAN_COPY.durationLabel}
      />
      <FieldLabel label={PLAN_COPY.startLabel} />
      <DayChips
        days={startOptions}
        selected={startDate}
        todayIso={todayIso}
        groupLabel={PLAN_COPY.startLabel}
        onSelect={onSelectStart}
      />
      <Text style={styles.subText}>{PLAN_COPY.until(endIso)}</Text>
      {notice ? <PlanInlineAlert notice={notice} /> : null}
    </>
  );
}

export function AddDishBody({
  plan,
  candidates,
  selectedDishId,
  selectedDay,
  planDays,
  todayIso,
  notice,
  onSelectDish,
  onSelectDay,
}: {
  readonly plan: RoutinePlanView;
  readonly candidates: readonly PlanCandidate[];
  readonly selectedDishId: string | null;
  readonly selectedDay: string | null;
  readonly planDays: readonly string[];
  readonly todayIso: string;
  readonly notice: InlineNotice | null;
  readonly onSelectDish: (dishId: string) => void;
  readonly onSelectDay: (iso: string) => void;
}) {
  const allInPlan =
    candidates.length > 0 && candidates.every((c) => findDishInPlan(plan, c.dishId) !== null);

  return (
    <>
      <FieldLabel label={PLAN_COPY.candidateLabel} />
      {candidates.length === 0 ? (
        <Text style={styles.subText}>{PLAN_COPY.noCandidates}</Text>
      ) : (
        <View
          style={styles.pickList}
          accessibilityRole="radiogroup"
          accessibilityLabel={PLAN_COPY.candidateLabel}
        >
          {candidates.map((candidate) => {
            const existing = findDishInPlan(plan, candidate.dishId);
            const disabled = existing !== null;
            const checked = !disabled && selectedDishId === candidate.dishId;
            const label = existing
              ? PLAN_COPY.inPlanA11y(candidate.name, existing.prepDate, todayIso)
              : candidate.name;
            return (
              <Pressable
                key={candidate.dishId}
                disabled={disabled}
                onPress={() => onSelectDish(candidate.dishId)}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked, disabled }}
                style={({ pressed }) => [
                  styles.pickRow,
                  checked && styles.pickRowChecked,
                  disabled && styles.pickRowDisabled,
                  pressed && !disabled && styles.pressed,
                ]}
                testID={`plan-candidate-${candidate.dishId}`}
              >
                <View style={disabled ? styles.dimmed : undefined}>
                  <PlanMiniThumb photoUri={candidate.photoUri} />
                </View>
                <View style={styles.itemTexts}>
                  <Text style={styles.itemName}>{candidate.name}</Text>
                  {existing ? (
                    <Text style={styles.itemSub}>
                      {PLAN_COPY.inPlanSub(existing.prepDate, todayIso)}
                    </Text>
                  ) : null}
                </View>
                <View
                  style={[styles.radio, checked && styles.radioChecked, disabled && styles.dimmed]}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  {checked ? <View style={styles.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
          {allInPlan ? <Text style={styles.subText}>{PLAN_COPY.allCandidatesInPlan}</Text> : null}
        </View>
      )}
      <FieldLabel label={PLAN_COPY.dayLabel} />
      <DayChips
        days={planDays}
        selected={selectedDay}
        todayIso={todayIso}
        groupLabel={PLAN_COPY.dayLabel}
        onSelect={onSelectDay}
      />
      {notice ? <PlanInlineAlert notice={notice} /> : null}
    </>
  );
}

export function RescheduleBody({
  item,
  planDays,
  selectedDay,
  todayIso,
  notice,
  onSelectDay,
}: {
  readonly item: RoutineItemView;
  readonly planDays: readonly string[];
  readonly selectedDay: string | null;
  readonly todayIso: string;
  readonly notice: InlineNotice | null;
  readonly onSelectDay: (iso: string) => void;
}) {
  return (
    <>
      <Text style={styles.subText}>{`${item.dishName} · ${longDateLabel(item.prepDate)}`}</Text>
      <FieldLabel label={PLAN_COPY.newDayLabel} />
      <DayChips
        days={planDays}
        selected={selectedDay}
        todayIso={todayIso}
        disabledIso={item.prepDate}
        groupLabel={PLAN_COPY.newDayLabel}
        onSelect={onSelectDay}
      />
      {notice ? <PlanInlineAlert notice={notice} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  subText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  inlineAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  inlineAlertTexts: {
    flex: 1,
    gap: spacing.xxs,
  },
  inlineAlertOverline: {
    ...typography.overline,
    color: colors.danger,
  },
  inlineAlertMessage: {
    ...typography.caption,
    ...fontWeight.semibold,
    color: colors.textPrimary,
  },
  chipsBleed: {
    marginHorizontal: -(spacing.md + spacing.xs),
  },
  chipsContent: {
    paddingHorizontal: spacing.md + spacing.xs,
    paddingVertical: spacing.xxs,
    gap: spacing.xs + spacing.xxs,
  },
  chip: {
    minWidth: CHIP_MIN_WIDTH,
    minHeight: CHIP_MIN_HEIGHT,
    paddingHorizontal: spacing.sm + spacing.xxs,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipDisabled: {
    opacity: 0.45,
  },
  chipWeekday: {
    ...typography.caption,
    ...fontWeight.bold,
    color: colors.textPrimary,
  },
  chipDay: {
    ...typography.subtitle,
    ...fontWeight.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  chipTextSelected: {
    color: colors.onPrimary,
  },
  miniThumb: {
    width: MINI_THUMB_SIZE,
    height: MINI_THUMB_SIZE,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  miniThumbPlaceholder: {
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemRow: {
    gap: spacing.sm + spacing.xxs,
    padding: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xxs,
  },
  itemTexts: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xxs,
  },
  itemName: {
    ...typography.body,
    ...fontWeight.bold,
    color: colors.textPrimary,
  },
  itemSub: {
    ...typography.caption,
    ...fontWeight.semibold,
    color: colors.textSecondary,
  },
  confirmBlock: {
    gap: spacing.sm,
  },
  confirmAsk: {
    ...typography.body,
    ...fontWeight.bold,
    color: colors.textPrimary,
  },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actionWrap: {
    flexGrow: 1,
  },
  rowButton: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowButtonText: {
    ...typography.caption,
    ...fontWeight.bold,
    color: colors.primary,
  },
  pickList: {
    gap: spacing.sm,
  },
  pickRow: {
    minHeight: touchTarget.comfortable,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xxs,
    paddingVertical: spacing.xs + spacing.xxs,
    paddingLeft: spacing.xs + spacing.xxs,
    paddingRight: spacing.md - spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  pickRowChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  pickRowDisabled: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  dimmed: {
    opacity: 0.45,
  },
  radio: {
    width: RADIO_SIZE,
    height: RADIO_SIZE,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  radioDot: {
    width: RADIO_DOT_SIZE,
    height: RADIO_DOT_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  pressed: {
    opacity: 0.78,
  },
});
