import { routineItemsForReminders } from '../../src/app/composition/feature-ports';
import type { RoutinePlanView } from '../../src/features/routine/domain/routine-types';

describe('routineItemsForReminders (A1 port between routine and reminders)', () => {
  it('flattens the items of every plan into scheduler input', async () => {
    const plans: RoutinePlanView[] = [
      {
        id: 'plan-1',
        period: 'week',
        startDate: '2026-11-30',
        endDate: '2026-12-06',
        items: [
          {
            id: 'item-1',
            planId: 'plan-1',
            dishId: 'dish-1',
            dishName: 'Moqueca Baiana de Peixe',
            prepDate: '2026-12-01',
            status: 'planned',
          },
        ],
      },
      {
        id: 'plan-2',
        period: 'week',
        startDate: '2026-12-07',
        endDate: '2026-12-13',
        items: [
          {
            id: 'item-2',
            planId: 'plan-2',
            dishId: 'dish-2',
            dishName: 'Bolo de Cenoura',
            prepDate: '2026-12-08',
            status: 'completed',
          },
        ],
      },
    ];

    await expect(routineItemsForReminders(async () => plans).list()).resolves.toEqual([
      {
        itemId: 'item-1',
        dishName: 'Moqueca Baiana de Peixe',
        prepDate: '2026-12-01',
        status: 'planned',
      },
      {
        itemId: 'item-2',
        dishName: 'Bolo de Cenoura',
        prepDate: '2026-12-08',
        status: 'completed',
      },
    ]);
  });
});
