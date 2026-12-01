import type {
  RoutineItemView,
  RoutinePlanView,
} from '../../src/features/routine/domain/routine-types';
import {
  addCalendarDays,
  dayNumber,
  dayReferenceLabel,
  findDishInPlan,
  listPendingItems,
  listPlanDays,
  listStartDateOptions,
  longDateLabel,
  shortDayLabel,
  spokenDateLabel,
} from '../../src/features/routine/domain/weekly-plan-model';

const TODAY = '2026-11-30'; // Monday

function makeItem(overrides: Partial<RoutineItemView> = {}): RoutineItemView {
  return {
    id: 'item-1',
    planId: 'plan-1',
    dishId: 'dish-1',
    dishName: 'Pad Thai de Camarão',
    prepDate: TODAY,
    status: 'planned',
    photoUri: null,
    ...overrides,
  };
}

function makePlan(overrides: Partial<RoutinePlanView> = {}): RoutinePlanView {
  return {
    id: 'plan-1',
    period: 'week',
    startDate: TODAY,
    endDate: '2026-12-06',
    items: [],
    ...overrides,
  };
}

describe('weekly-plan-model (UX-03 §1, RN12)', () => {
  it('lists days from today to endDate for an ongoing plan, omitting past days', () => {
    const plan = makePlan({
      period: 'fortnight',
      startDate: '2026-11-26',
      endDate: '2026-12-09',
    });

    const days = listPlanDays(plan, TODAY);
    expect(days[0]).toBe(TODAY);
    expect(days[days.length - 1]).toBe('2026-12-09');
    expect(days).toHaveLength(10);
  });

  it('starts at plan.startDate for a future plan and caps at 14 days', () => {
    const future = makePlan({
      period: 'week',
      startDate: '2026-12-03',
      endDate: '2026-12-09',
    });
    expect(listPlanDays(future, TODAY)).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
    ]);

    const overlong = makePlan({
      period: 'fortnight',
      startDate: TODAY,
      endDate: '2026-12-20',
    });
    expect(listPlanDays(overlong, TODAY)).toHaveLength(14);
  });

  it('offers 7 start-date options starting from today', () => {
    const options = listStartDateOptions(TODAY);
    expect(options).toHaveLength(7);
    expect(options[0]).toBe('2026-11-30');
    expect(options[6]).toBe('2026-12-06');
  });

  it('returns only past-day planned items as pending (completed past items are excluded)', () => {
    const plan = makePlan({
      startDate: '2026-11-26',
      endDate: '2026-12-09',
      items: [
        makeItem({ id: 'i1', prepDate: '2026-11-28', status: 'planned' }),
        makeItem({ id: 'i2', prepDate: '2026-11-29', status: 'completed' }),
        makeItem({ id: 'i3', prepDate: TODAY, status: 'planned' }),
      ],
    });

    expect(listPendingItems(plan, TODAY).map((i) => i.id)).toEqual(['i1']);
  });

  it('isolates the one-dish-per-plan rule in findDishInPlan', () => {
    const existing = makeItem({ id: 'i1', dishId: 'dish-a', prepDate: '2026-12-03' });
    const plan = makePlan({ items: [existing] });

    expect(findDishInPlan(plan, 'dish-a')).toEqual(existing);
    expect(findDishInPlan(plan, 'dish-b')).toBeNull();
    expect(findDishInPlan(null, 'dish-a')).toBeNull();
  });

  it('formats PT-BR labels without relying on Intl', () => {
    expect(addCalendarDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(dayNumber('2026-12-03')).toBe('3');
    expect(shortDayLabel('2026-11-30', TODAY)).toBe('Hoje');
    expect(shortDayLabel('2026-12-01', TODAY)).toBe('Amanhã');
    expect(shortDayLabel('2026-12-03', TODAY)).toBe('Qui');
    expect(longDateLabel('2026-11-30')).toBe('Segunda, 30 de novembro');
    expect(longDateLabel('2026-12-06')).toBe('Domingo, 6 de dezembro');
    expect(spokenDateLabel('2026-11-30', TODAY)).toBe('Hoje, segunda, 30 de novembro');
    expect(spokenDateLabel('2026-12-01', TODAY)).toBe('Amanhã, terça, 1 de dezembro');
    expect(spokenDateLabel('2026-12-03', TODAY)).toBe('Quinta, 3 de dezembro');
    expect(dayReferenceLabel('2026-11-30', TODAY)).toBe('hoje');
    expect(dayReferenceLabel('2026-12-01', TODAY)).toBe('amanhã');
    expect(dayReferenceLabel('2026-12-02', TODAY)).toBe('quarta, 2');
  });
});
