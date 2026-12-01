import type { RefObject } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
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
import { Button, Icon, Skeleton, TextLink } from '../../../shared/ui';
import type { RoutineItemView, RoutinePlanView } from '../domain/routine-types';
import {
  dayNumber,
  listPendingItems,
  listPlanDays,
  shortDayLabel,
  spokenDateLabel,
} from '../domain/weekly-plan-model';
import { PLAN_COPY } from './copy';

export interface PlanStripProps {
  readonly state:
    | { readonly kind: 'loading' }
    | { readonly kind: 'error' }
    | { readonly kind: 'ready'; readonly plan: RoutinePlanView | null };
  readonly todayIso: string;
  readonly onRetryLoad: () => void;
  readonly onCreatePlan: () => void;
  readonly onOpenDay: (iso: string) => void;
  readonly onOpenPending: () => void;
  readonly registerOpenerRef: (key: string, node: View | null) => void;
  readonly firstDayRef: RefObject<View | null>;
}

const DAY_MIN_WIDTH = 58;
const DAY_MIN_HEIGHT = 84;
const DAY_GAP = spacing.xs + spacing.xxs;
const DAY_SNAP_INTERVAL = DAY_MIN_WIDTH + DAY_GAP;
const DOT_SIZE = 22;
const EMPTY_SLOT_SIZE = 18;
const SKELETON_COUNT = 6;
/** Above 1.2x font scale, day cards widen beyond 58 dp so fixed snap intervals would misalign. */
const SNAP_MAX_FONT_SCALE = 1.2;

export function PlanStrip({
  state,
  todayIso,
  onRetryLoad,
  onCreatePlan,
  onOpenDay,
  onOpenPending,
  registerOpenerRef,
  firstDayRef,
}: PlanStripProps) {
  const { fontScale } = useWindowDimensions();

  if (state.kind === 'loading') {
    return (
      <View
        style={styles.bleed}
        accessibilityState={{ busy: true }}
        accessibilityLabel={PLAN_COPY.loadingLabel}
        testID="weekly-plan-loading"
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.stripScroll}
          contentContainerStyle={styles.stripContent}
        >
          {Array.from({ length: SKELETON_COUNT }, (_, idx) => (
            <Skeleton key={idx} width={DAY_MIN_WIDTH} height={DAY_MIN_HEIGHT} radius="md" />
          ))}
        </ScrollView>
      </View>
    );
  }

  if (state.kind === 'error') {
    return (
      <View style={styles.errorBox} accessibilityRole="alert" testID="weekly-plan-error">
        <Text style={styles.errorText}>{PLAN_COPY.loadError}</Text>
        <TextLink label={PLAN_COPY.retry} onPress={onRetryLoad} />
      </View>
    );
  }

  if (!state.plan) {
    return (
      <View style={styles.inviteBox} testID="weekly-plan-invite">
        <View style={styles.inviteLeft}>
          <Icon name="calendar" size={22} color={colors.primary} />
          <Text style={styles.inviteTitle}>{PLAN_COPY.emptyTitle}</Text>
        </View>
        <View
          ref={(node) => registerOpenerRef('create', node)}
          collapsable={false}
          style={styles.inviteAction}
        >
          <Button label={PLAN_COPY.createButton} size="sm" onPress={onCreatePlan} />
        </View>
      </View>
    );
  }

  const days = listPlanDays(state.plan, todayIso);
  const pending = listPendingItems(state.plan, todayIso);
  const useSnap = fontScale <= SNAP_MAX_FONT_SCALE;

  return (
    <View style={styles.bleed} accessibilityLabel={PLAN_COPY.stripLabel} testID="weekly-plan-strip">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.stripScroll}
        decelerationRate={useSnap ? 'fast' : 'normal'}
        snapToInterval={useSnap ? DAY_SNAP_INTERVAL : undefined}
        snapToAlignment="start"
        contentContainerStyle={styles.stripContent}
      >
        {pending.length > 0 ? (
          <View
            ref={(node) => registerOpenerRef('pending', node)}
            collapsable={false}
            style={styles.cellWrap}
          >
            <Pressable
              onPress={onOpenPending}
              accessibilityRole="button"
              accessibilityLabel={PLAN_COPY.pendingA11y}
              accessibilityHint={PLAN_COPY.dayHint}
              style={({ pressed }) => [styles.pendingCard, pressed && styles.pressed]}
              testID="weekly-plan-pending"
            >
              <Icon name="clock" size={20} color={colors.textSecondary} />
              <Text style={styles.pendingText}>{PLAN_COPY.pendingLabel}</Text>
            </Pressable>
          </View>
        ) : null}

        {days.map((iso, index) => {
          const items = state.plan!.items.filter((item) => item.prepDate === iso);
          const isToday = iso === todayIso;
          const label = `${spokenDateLabel(iso, todayIso)}. ${
            items.length > 0
              ? items
                  .map((item) =>
                    item.status === 'completed'
                      ? `${item.dishName}, ${PLAN_COPY.cooked.toLowerCase()}`
                      : item.dishName,
                  )
                  .join('; ')
              : PLAN_COPY.nothingPlanned
          }`;

          return (
            <View
              key={iso}
              ref={(node) => {
                registerOpenerRef(`day:${iso}`, node);
                if (index === 0) {
                  (firstDayRef as { current: View | null }).current = node;
                }
              }}
              collapsable={false}
              style={styles.cellWrap}
            >
              <Pressable
                onPress={() => onOpenDay(iso)}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={PLAN_COPY.dayHint}
                accessibilityState={{ selected: isToday }}
                style={({ pressed }) => [
                  styles.dayCard,
                  isToday && styles.dayCardToday,
                  pressed && styles.pressed,
                ]}
                testID={`weekly-plan-day-${iso}`}
              >
                <Text style={[styles.dayWeekday, isToday && styles.dayWeekdayToday]}>
                  {shortDayLabel(iso, todayIso)}
                </Text>
                <Text style={[styles.dayNumber, isToday && styles.dayNumberToday]}>
                  {dayNumber(iso)}
                </Text>
                <View
                  style={styles.dotsRow}
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                >
                  <DayDots items={items} isToday={isToday} />
                </View>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function DayDots({
  items,
  isToday,
}: {
  readonly items: readonly RoutineItemView[];
  readonly isToday: boolean;
}) {
  if (items.length === 0) {
    return <View style={[styles.emptySlot, isToday && styles.emptySlotToday]} />;
  }

  const shown = items.length > 3 ? items.slice(0, 2) : items;
  const overflow = items.length > 3 ? items.length - 2 : 0;

  return (
    <>
      {shown.map((item, idx) => (
        <View
          key={item.id}
          style={[
            styles.dot,
            idx > 0 && styles.dotOverlap,
            isToday ? styles.dotBorderToday : styles.dotBorderDefault,
            item.status === 'completed'
              ? isToday
                ? styles.dotDoneToday
                : styles.dotDone
              : styles.dotDishFallback,
          ]}
        >
          {item.status === 'completed' ? (
            <Icon name="check" size={12} color={isToday ? colors.onAccent : colors.onPrimary} />
          ) : item.photoUri ? (
            <Image source={{ uri: item.photoUri }} style={styles.dotImage} resizeMode="cover" />
          ) : (
            <Text style={styles.dotInitial}>{dishInitial(item.dishName)}</Text>
          )}
        </View>
      ))}
      {overflow > 0 ? (
        <View
          style={[
            styles.dot,
            styles.dotOverlap,
            isToday ? styles.dotBorderToday : styles.dotBorderDefault,
            styles.dotMore,
          ]}
        >
          <Text style={styles.dotMoreText}>{`+${overflow}`}</Text>
        </View>
      ) : null}
    </>
  );
}

function dishInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : '•';
}

const styles = StyleSheet.create({
  bleed: {
    marginHorizontal: -(spacing.md + spacing.xs),
    flexShrink: 0,
  },
  stripScroll: {
    flexGrow: 0,
  },
  stripContent: {
    paddingHorizontal: spacing.md + spacing.xs,
    paddingVertical: spacing.xxs,
    gap: DAY_GAP,
    alignItems: 'stretch',
  },
  cellWrap: {
    flexShrink: 0,
  },
  dayCard: {
    minWidth: DAY_MIN_WIDTH,
    minHeight: DAY_MIN_HEIGHT,
    paddingVertical: spacing.xs + spacing.xxs,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayCardToday: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayWeekday: {
    ...typography.caption,
    ...fontWeight.bold,
    color: colors.textSecondary,
  },
  dayWeekdayToday: {
    color: colors.primarySoft,
  },
  dayNumber: {
    ...typography.subtitle,
    ...fontWeight.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  dayNumberToday: {
    color: colors.onPrimary,
  },
  dotsRow: {
    marginTop: spacing.xs,
    minHeight: DOT_SIZE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOverlap: {
    marginLeft: -spacing.sm,
  },
  dotBorderDefault: {
    borderColor: colors.surface,
  },
  dotBorderToday: {
    borderColor: colors.primary,
  },
  dotDone: {
    backgroundColor: colors.primary,
  },
  dotDoneToday: {
    backgroundColor: colors.accent,
  },
  dotDishFallback: {
    backgroundColor: colors.primarySoft,
  },
  dotImage: {
    width: DOT_SIZE,
    height: DOT_SIZE,
  },
  dotInitial: {
    ...typography.overline,
    color: colors.primary,
  },
  dotMore: {
    backgroundColor: colors.surfaceAlt,
  },
  dotMoreText: {
    ...typography.overline,
    color: colors.textPrimary,
  },
  emptySlot: {
    width: EMPTY_SLOT_SIZE,
    height: EMPTY_SLOT_SIZE,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: colors.control,
  },
  emptySlotToday: {
    borderColor: colors.primarySoft,
  },
  pendingCard: {
    minWidth: touchTarget.min,
    minHeight: DAY_MIN_HEIGHT,
    paddingHorizontal: spacing.md - spacing.xs,
    paddingVertical: spacing.xs + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: colors.primaryOutline,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + spacing.xxs,
  },
  pendingText: {
    ...typography.caption,
    ...fontWeight.bold,
    color: colors.textSecondary,
  },
  inviteBox: {
    minHeight: DAY_MIN_HEIGHT,
    paddingHorizontal: spacing.md - spacing.xs,
    paddingVertical: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: colors.primaryOutline,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inviteLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xxs,
    flexShrink: 1,
    flexGrow: 1,
  },
  inviteTitle: {
    ...typography.body,
    ...fontWeight.bold,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  inviteAction: {
    flexShrink: 0,
  },
  errorBox: {
    minHeight: DAY_MIN_HEIGHT,
    paddingHorizontal: spacing.md - spacing.xs,
    paddingVertical: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  errorText: {
    ...typography.caption,
    ...fontWeight.semibold,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.78,
  },
});
