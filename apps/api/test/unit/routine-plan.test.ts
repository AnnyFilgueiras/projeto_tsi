import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { DatabaseClient } from '../../src/db/client.js';
import { createRoutineAppliers } from '../../src/modules/routine/internal/applier.js';
import {
  computePlanEndDate,
  dateRangesOverlap,
  isDateWithinRange,
  isValidIsoDate,
  utcDateMinusDays,
} from '../../src/modules/routine/internal/date-utils.js';
import {
  RoutinePlanService,
  type InsertRoutineItemInput,
  type InsertRoutinePlanInput,
  type RoutineItemWithPlan,
  type RoutinePlanStore,
  type StoredRoutineItem,
  type StoredRoutinePlan,
} from '../../src/modules/routine/internal/plan-service.js';
import type {
  RoutinePlanDto,
  SuggestionRecord,
} from '../../src/modules/routine/public/routine-public.js';
import type {
  HttpIdempotencyRecord,
  SaveHttpIdempotencyInput,
} from '../../src/shared/http-idempotency.js';
import type { Tx } from '../../src/shared/tx.js';

const FAKE_TX = {} as Tx;

function createFakeDbClient(): DatabaseClient {
  return {
    withTransaction: async <T>(fn: (tx: Tx) => Promise<T>) => fn(FAKE_TX),
  } as unknown as DatabaseClient;
}

class InMemoryRoutinePlanStore implements RoutinePlanStore {
  readonly idempotencyKeys = new Map<string, HttpIdempotencyRecord>();
  readonly plans = new Map<string, StoredRoutinePlan>();
  readonly items = new Map<string, StoredRoutineItem>();
  readonly candidates = new Set<string>();

  addCandidate(accountId: string, dishId: string): void {
    this.candidates.add(`${accountId}:${dishId}`);
  }

  async acquireIdempotencyLock(): Promise<void> {}

  async acquirePlanLock(): Promise<void> {}

  async findIdempotencyKey(
    accountId: string,
    idempotencyKey: string,
  ): Promise<HttpIdempotencyRecord | null> {
    return this.idempotencyKeys.get(`${accountId}:${idempotencyKey}`) ?? null;
  }

  async saveIdempotencyKey(input: SaveHttpIdempotencyInput): Promise<void> {
    this.idempotencyKeys.set(`${input.accountId}:${input.idempotencyKey}`, {
      accountId: input.accountId,
      idempotencyKey: input.idempotencyKey,
      endpoint: input.endpoint,
      payloadHash: input.payloadHash,
      statusCode: input.statusCode,
      responseBody: input.responseBody,
      createdAt: input.now,
      expiresAt: input.expiresAt,
    });
  }

  async deleteIdempotencyKey(accountId: string, idempotencyKey: string): Promise<void> {
    this.idempotencyKeys.delete(`${accountId}:${idempotencyKey}`);
  }

  async findPlanById(planId: string): Promise<StoredRoutinePlan | null> {
    return this.plans.get(planId) ?? null;
  }

  async findPlanByIdForUser(accountId: string, planId: string): Promise<StoredRoutinePlan | null> {
    const plan = this.plans.get(planId);
    if (!plan || plan.userId !== accountId) {
      return null;
    }
    return plan;
  }

  async findOverlappingPlan(
    accountId: string,
    startDate: string,
    endDate: string,
  ): Promise<StoredRoutinePlan | null> {
    for (const plan of this.plans.values()) {
      if (
        plan.userId === accountId &&
        dateRangesOverlap(plan.startDate, plan.endDate, startDate, endDate)
      ) {
        return plan;
      }
    }
    return null;
  }

  async insertPlan(input: InsertRoutinePlanInput): Promise<StoredRoutinePlan> {
    const plan: StoredRoutinePlan = {
      id: input.id,
      userId: input.userId,
      period: input.period,
      startDate: input.startDate,
      endDate: input.endDate,
    };
    this.plans.set(plan.id, plan);
    return plan;
  }

  async findCandidateByDishForUser(
    accountId: string,
    dishId: string,
  ): Promise<SuggestionRecord | null> {
    if (!this.candidates.has(`${accountId}:${dishId}`)) {
      return null;
    }
    return {
      id: randomUUID(),
      userId: accountId,
      dishId,
      status: 'candidate',
      sessionKey: 'sess:test',
      presentedAt: '2026-11-29T10:00:00.000Z',
      decidedAt: '2026-11-29T10:01:00.000Z',
    };
  }

  async findItemById(itemId: string): Promise<StoredRoutineItem | null> {
    return this.items.get(itemId) ?? null;
  }

  async findItemByPlanAndDish(planId: string, dishId: string): Promise<StoredRoutineItem | null> {
    for (const item of this.items.values()) {
      if (item.planId === planId && item.dishId === dishId) {
        return item;
      }
    }
    return null;
  }

  async insertItem(input: InsertRoutineItemInput): Promise<StoredRoutineItem> {
    const item: StoredRoutineItem = {
      id: input.id,
      planId: input.planId,
      userId: input.userId,
      dishId: input.dishId,
      prepDate: input.prepDate,
      status: input.status,
    };
    this.items.set(item.id, item);
    return item;
  }

  async findItemWithPlanForUser(
    accountId: string,
    itemId: string,
  ): Promise<RoutineItemWithPlan | null> {
    const item = this.items.get(itemId);
    if (!item || item.userId !== accountId) {
      return null;
    }
    const plan = this.plans.get(item.planId);
    if (!plan) {
      return null;
    }
    return { item, plan };
  }

  async updateItemPrepDate(
    accountId: string,
    itemId: string,
    prepDate: string,
  ): Promise<StoredRoutineItem | null> {
    const existing = this.items.get(itemId);
    if (!existing || existing.userId !== accountId) {
      return null;
    }
    const updated: StoredRoutineItem = { ...existing, prepDate };
    this.items.set(itemId, updated);
    return updated;
  }

  async deleteItemForUser(accountId: string, itemId: string): Promise<boolean> {
    const existing = this.items.get(itemId);
    if (!existing || existing.userId !== accountId) {
      return false;
    }
    this.items.delete(itemId);
    return true;
  }

  async listActivePlansWithItems(
    accountId: string,
    minEndDate: string,
  ): Promise<readonly RoutinePlanDto[]> {
    const matchingPlans = [...this.plans.values()]
      .filter((plan) => plan.userId === accountId && plan.endDate >= minEndDate)
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));

    return matchingPlans.map((plan) => ({
      id: plan.id,
      period: plan.period,
      startDate: plan.startDate,
      items: [...this.items.values()]
        .filter((item) => item.planId === plan.id)
        .sort((a, b) => a.prepDate.localeCompare(b.prepDate) || a.id.localeCompare(b.id))
        .map((item) => ({
          id: item.id,
          dishId: item.dishId,
          prepDate: item.prepDate,
          status: item.status,
        })),
      shoppingList: null,
    }));
  }
}

describe('routine date rules (UC05, RN12)', () => {
  it('RN12: validates calendar ISO dates strictly without silent rollover', () => {
    expect(isValidIsoDate('2026-11-29')).toBe(true);
    expect(isValidIsoDate('2028-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-11-29T00:00:00Z')).toBe(false);
    expect(isValidIsoDate('not-a-date')).toBe(false);
  });

  it('UC05: computes inclusive endDate for week (7 days) and fortnight (14 days) across month/year boundaries', () => {
    expect(computePlanEndDate('2026-11-29', 'week')).toBe('2026-12-05');
    expect(computePlanEndDate('2026-11-29', 'fortnight')).toBe('2026-12-12');
    expect(computePlanEndDate('2026-12-28', 'week')).toBe('2027-01-03');
    expect(computePlanEndDate('2028-02-25', 'week')).toBe('2028-03-02');
  });

  it('UC05: detects overlapping vs adjacent inclusive date ranges and checks range membership', () => {
    expect(dateRangesOverlap('2026-11-29', '2026-12-05', '2026-12-06', '2026-12-12')).toBe(false);
    expect(dateRangesOverlap('2026-11-29', '2026-12-05', '2026-12-05', '2026-12-11')).toBe(true);
    expect(dateRangesOverlap('2026-11-29', '2026-12-12', '2026-12-01', '2026-12-03')).toBe(true);

    expect(isDateWithinRange('2026-11-29', '2026-11-29', '2026-12-05')).toBe(true);
    expect(isDateWithinRange('2026-12-05', '2026-11-29', '2026-12-05')).toBe(true);
    expect(isDateWithinRange('2026-11-28', '2026-11-29', '2026-12-05')).toBe(false);
    expect(isDateWithinRange('2026-12-06', '2026-11-29', '2026-12-05')).toBe(false);
  });

  it('computes UTC cutoff date (today UTC minus 1 day) for download-set active plans', () => {
    expect(utcDateMinusDays(new Date('2026-12-01T00:15:00.000Z'), 1)).toBe('2026-11-30');
    expect(utcDateMinusDays(new Date('2026-01-01T23:59:59.000Z'), 1)).toBe('2025-12-31');
  });
});

describe('RoutinePlanService (UC05, RN11, RN12, P05)', () => {
  it('UC05 / P05: creates week and fortnight plans with shoppingList null, allows past startDate, replays Idempotency-Key, and rejects overlaps', async () => {
    const store = new InMemoryRoutinePlanStore();
    const service = new RoutinePlanService({
      dbClient: createFakeDbClient(),
      store,
      clock: () => new Date('2026-11-29T12:00:00.000Z'),
    });
    const accountA = randomUUID();
    const accountB = randomUUID();
    const weekPlanId = randomUUID();
    const weekKey = randomUUID();

    // Past startDate is explicitly permitted (server does not know user timezone).
    const createdWeek = await service.createPlan(
      accountA,
      { id: weekPlanId, period: 'week', startDate: '2026-11-20' },
      weekKey,
    );
    expect(createdWeek).toEqual({
      id: weekPlanId,
      period: 'week',
      startDate: '2026-11-20',
      items: [],
      shoppingList: null,
    });
    expect('endDate' in createdWeek).toBe(false);

    // Same Idempotency-Key + same payload replays the exact stored response.
    const replayed = await service.createPlan(
      accountA,
      { id: weekPlanId, period: 'week', startDate: '2026-11-20' },
      weekKey,
    );
    expect(replayed).toEqual(createdWeek);

    // Adjacent fortnight plan starting the day after endDate (2026-11-26 -> 2026-11-27) succeeds.
    const fortnightPlanId = randomUUID();
    const createdFortnight = await service.createPlan(
      accountA,
      { id: fortnightPlanId, period: 'fortnight', startDate: '2026-11-27' },
      randomUUID(),
    );
    expect(createdFortnight.period).toBe('fortnight');
    expect(createdFortnight.shoppingList).toBeNull();

    // Overlapping period for the same account fails with 422 business-rule.
    await expect(
      service.createPlan(
        accountA,
        { id: randomUUID(), period: 'week', startDate: '2026-12-10' },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      problem: { status: 422, type: 'business-rule' },
    });

    // Another account can create a plan on the exact same period.
    const otherAccountPlan = await service.createPlan(
      accountB,
      { id: randomUUID(), period: 'week', startDate: '2026-11-20' },
      randomUUID(),
    );
    expect(otherAccountPlan.startDate).toBe('2026-11-20');
  });

  it('UC05 / RN11 / RN12: validates candidate status, date bounds, dish uniqueness per plan, same-day multiplicity, and plan ownership', async () => {
    const store = new InMemoryRoutinePlanStore();
    const service = new RoutinePlanService({
      dbClient: createFakeDbClient(),
      store,
      clock: () => new Date('2026-11-29T12:00:00.000Z'),
    });
    const accountA = randomUUID();
    const accountB = randomUUID();
    const planId = randomUUID();
    const dishCandidate1 = randomUUID();
    const dishCandidate2 = randomUUID();
    const dishNotCandidate = randomUUID();

    store.addCandidate(accountA, dishCandidate1);
    store.addCandidate(accountA, dishCandidate2);

    await service.createPlan(
      accountA,
      { id: planId, period: 'week', startDate: '2026-11-29' },
      randomUUID(),
    );

    // Add first candidate on startDate -> planned.
    const item1Id = randomUUID();
    const item1 = await service.createRoutineItem(
      accountA,
      planId,
      { id: item1Id, dishId: dishCandidate1, prepDate: '2026-11-29' },
      randomUUID(),
    );
    expect(item1).toEqual({
      id: item1Id,
      dishId: dishCandidate1,
      prepDate: '2026-11-29',
      status: 'planned',
    });

    // Multiple different candidate dishes on the same day are allowed.
    const item2Id = randomUUID();
    const item2 = await service.createRoutineItem(
      accountA,
      planId,
      { id: item2Id, dishId: dishCandidate2, prepDate: '2026-11-29' },
      randomUUID(),
    );
    expect(item2.prepDate).toBe('2026-11-29');

    // Duplicate dish in the same plan -> 422.
    await expect(
      service.createRoutineItem(
        accountA,
        planId,
        { id: randomUUID(), dishId: dishCandidate1, prepDate: '2026-12-01' },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      problem: { status: 422, type: 'business-rule' },
    });

    // Non-candidate dish -> 422.
    await expect(
      service.createRoutineItem(
        accountA,
        planId,
        { id: randomUUID(), dishId: dishNotCandidate, prepDate: '2026-12-01' },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      problem: { status: 422, type: 'business-rule' },
    });

    // Date outside [2026-11-29, 2026-12-05] -> 422.
    await expect(
      service.createRoutineItem(
        accountA,
        planId,
        { id: randomUUID(), dishId: dishCandidate2, prepDate: '2026-12-06' },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      problem: { status: 422, type: 'business-rule' },
    });

    // Plan owned by another account -> 404.
    store.addCandidate(accountB, dishCandidate1);
    await expect(
      service.createRoutineItem(
        accountB,
        planId,
        { id: randomUUID(), dishId: dishCandidate1, prepDate: '2026-11-30' },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      problem: { status: 404, type: 'not-found' },
    });
  });
});

describe('RoutineApplier (P01, UC05, RN12, RNF09)', () => {
  it('RN12 / RNF09: reschedules and removes routine items inside tx, rejecting out-of-range dates and foreign/missing items', async () => {
    const store = new InMemoryRoutinePlanStore();
    const service = new RoutinePlanService({
      dbClient: createFakeDbClient(),
      store,
      clock: () => new Date('2026-11-29T12:00:00.000Z'),
    });
    const [rescheduleApplier, removeApplier] = createRoutineAppliers({ store });

    const accountA = randomUUID();
    const accountB = randomUUID();
    const planId = randomUUID();
    const dishId = randomUUID();
    const itemId = randomUUID();
    store.addCandidate(accountA, dishId);

    // Create a plan whose startDate is already in the past (RN12: overdue item stays planned & reschedulable).
    await service.createPlan(
      accountA,
      { id: planId, period: 'week', startDate: '2026-11-25' },
      randomUUID(),
    );
    await service.createRoutineItem(
      accountA,
      planId,
      { id: itemId, dishId, prepDate: '2026-11-26' },
      randomUUID(),
    );

    // Out-of-period reschedule -> rejected business-rule.
    const outOfRange = await rescheduleApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.reschedule',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: { itemId, newDate: '2026-12-02' },
      },
      { accountId: accountA, tx: FAKE_TX },
    );
    expect(outOfRange).toMatchObject({
      status: 'rejected',
      error: { status: 422, type: 'business-rule' },
    });

    // Foreign account reschedule -> rejected not-found.
    const foreignReschedule = await rescheduleApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.reschedule',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: { itemId, newDate: '2026-12-01' },
      },
      { accountId: accountB, tx: FAKE_TX },
    );
    expect(foreignReschedule).toMatchObject({
      status: 'rejected',
      error: { status: 404, type: 'not-found' },
    });

    // Valid reschedule within [2026-11-25, 2026-12-01] -> confirmed and updates prepDate.
    const confirmedReschedule = await rescheduleApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.reschedule',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: { itemId, newDate: '2026-12-01' },
      },
      { accountId: accountA, tx: FAKE_TX },
    );
    expect(confirmedReschedule).toEqual({ status: 'confirmed' });
    expect(store.items.get(itemId)?.prepDate).toBe('2026-12-01');
    expect(store.items.get(itemId)?.status).toBe('planned');

    // Foreign account remove -> rejected not-found.
    const foreignRemove = await removeApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.remove',
        createdAt: '2026-11-29T12:01:00.000Z',
        payload: { itemId },
      },
      { accountId: accountB, tx: FAKE_TX },
    );
    expect(foreignRemove).toMatchObject({
      status: 'rejected',
      error: { status: 404, type: 'not-found' },
    });
    expect(store.items.has(itemId)).toBe(true);

    // Owner remove -> confirmed and deletes row.
    const confirmedRemove = await removeApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.remove',
        createdAt: '2026-11-29T12:02:00.000Z',
        payload: { itemId },
      },
      { accountId: accountA, tx: FAKE_TX },
    );
    expect(confirmedRemove).toEqual({ status: 'confirmed' });
    expect(store.items.has(itemId)).toBe(false);
  });

  it('P01: rejects malformed payloads in item.reschedule and item.remove with business-rule', async () => {
    const store = new InMemoryRoutinePlanStore();
    const [rescheduleApplier, removeApplier] = createRoutineAppliers({ store });
    const accountId = randomUUID();

    const invalidDate = await rescheduleApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.reschedule',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: { itemId: randomUUID(), newDate: '2026-02-30' },
      },
      { accountId, tx: FAKE_TX },
    );
    expect(invalidDate).toMatchObject({
      status: 'rejected',
      error: { status: 422, type: 'business-rule' },
    });

    const invalidRemove = await removeApplier.apply(
      {
        opId: randomUUID(),
        type: 'item.remove',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: { itemId: 'not-a-uuid' },
      },
      { accountId, tx: FAKE_TX },
    );
    expect(invalidRemove).toMatchObject({
      status: 'rejected',
      error: { status: 422, type: 'business-rule' },
    });
  });

  it('P05: rejects Idempotency-Key reuse with different payload (key-reused) and duplicate IDs with a new key', async () => {
    const store = new InMemoryRoutinePlanStore();
    const service = new RoutinePlanService({
      dbClient: createFakeDbClient(),
      store,
      clock: () => new Date('2026-11-29T12:00:00.000Z'),
    });
    const accountId = randomUUID();
    const planId = randomUUID();
    const sharedKey = randomUUID();

    await service.createPlan(
      accountId,
      { id: planId, period: 'week', startDate: '2026-11-29' },
      sharedKey,
    );

    await expect(
      service.createPlan(
        accountId,
        { id: randomUUID(), period: 'week', startDate: '2026-12-10' },
        sharedKey,
      ),
    ).rejects.toMatchObject({
      problem: { status: 422, type: 'key-reused' },
    });

    await expect(
      service.createPlan(
        accountId,
        { id: planId, period: 'week', startDate: '2026-12-10' },
        randomUUID(),
      ),
    ).rejects.toMatchObject({
      problem: { status: 422, type: 'business-rule' },
    });
  });

  it('UC05: listActivePlans filters by endDate >= today(UTC) - 1 day and sorts items by prepDate', async () => {
    const store = new InMemoryRoutinePlanStore();
    const service = new RoutinePlanService({
      dbClient: createFakeDbClient(),
      store,
      clock: () => new Date('2026-11-29T12:00:00.000Z'),
    });
    const accountId = randomUUID();
    const dishA = randomUUID();
    const dishB = randomUUID();
    store.addCandidate(accountId, dishA);
    store.addCandidate(accountId, dishB);

    // Ends 2026-11-27 (< 2026-11-28 cutoff) -> excluded.
    await service.createPlan(
      accountId,
      { id: randomUUID(), period: 'week', startDate: '2026-11-21' },
      randomUUID(),
    );
    // Ends 2026-12-04 (>= 2026-11-28 cutoff) -> included.
    const activePlanId = randomUUID();
    await service.createPlan(
      accountId,
      { id: activePlanId, period: 'week', startDate: '2026-11-28' },
      randomUUID(),
    );
    const laterItemId = randomUUID();
    const earlierItemId = randomUUID();
    await service.createRoutineItem(
      accountId,
      activePlanId,
      { id: laterItemId, dishId: dishA, prepDate: '2026-12-03' },
      randomUUID(),
    );
    await service.createRoutineItem(
      accountId,
      activePlanId,
      { id: earlierItemId, dishId: dishB, prepDate: '2026-11-29' },
      randomUUID(),
    );

    const active = await service.listActivePlans(accountId, new Date('2026-11-29T18:00:00.000Z'));
    expect(active).toHaveLength(1);
    expect(active[0]?.id).toBe(activePlanId);
    expect(active[0]?.items.map((item) => item.id)).toEqual([earlierItemId, laterItemId]);
  });
});
