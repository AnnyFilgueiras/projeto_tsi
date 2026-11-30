import type { DatabaseClient } from '../../../db/client.js';
import {
  executeIdempotentHttpMutation,
  type HttpIdempotencyStore,
} from '../../../shared/http-idempotency.js';
import {
  businessRuleProblem,
  notFoundProblem,
  ProblemError,
  validationProblem,
} from '../../../shared/problem.js';
import type { Tx } from '../../../shared/tx.js';
import type {
  PlanPeriod,
  RoutineItemDto,
  RoutineItemStatus,
  RoutinePlanDto,
  SuggestionRecord,
} from '../public/routine-public.js';
import {
  computePlanEndDate,
  isDateWithinRange,
  isValidIsoDate,
  utcDateMinusDays,
} from './date-utils.js';

export interface StoredRoutinePlan {
  readonly id: string;
  readonly userId: string;
  readonly period: PlanPeriod;
  readonly startDate: string;
  readonly endDate: string;
}

export interface StoredRoutineItem {
  readonly id: string;
  readonly planId: string;
  readonly userId: string;
  readonly dishId: string;
  readonly prepDate: string;
  readonly status: RoutineItemStatus;
}

export interface RoutineItemWithPlan {
  readonly item: StoredRoutineItem;
  readonly plan: StoredRoutinePlan;
}

export interface InsertRoutinePlanInput {
  readonly id: string;
  readonly userId: string;
  readonly period: PlanPeriod;
  readonly startDate: string;
  readonly endDate: string;
  readonly createdAt: Date;
}

export interface InsertRoutineItemInput {
  readonly id: string;
  readonly planId: string;
  readonly userId: string;
  readonly dishId: string;
  readonly prepDate: string;
  readonly status: RoutineItemStatus;
  readonly createdAt: Date;
}

export interface CreatePlanInput {
  readonly id: string;
  readonly period: PlanPeriod;
  readonly startDate: string;
}

export interface CreateRoutineItemInput {
  readonly id: string;
  readonly dishId: string;
  readonly prepDate: string;
}

export interface RoutinePlanStore extends HttpIdempotencyStore {
  acquirePlanLock(accountId: string, tx: Tx): Promise<void>;
  findPlanById(planId: string, tx?: Tx): Promise<StoredRoutinePlan | null>;
  findPlanByIdForUser(
    accountId: string,
    planId: string,
    tx?: Tx,
  ): Promise<StoredRoutinePlan | null>;
  findOverlappingPlan(
    accountId: string,
    startDate: string,
    endDate: string,
    tx?: Tx,
  ): Promise<StoredRoutinePlan | null>;
  insertPlan(input: InsertRoutinePlanInput, tx: Tx): Promise<StoredRoutinePlan>;
  findCandidateByDishForUser(
    accountId: string,
    dishId: string,
    tx?: Tx,
  ): Promise<SuggestionRecord | null>;
  findItemById(itemId: string, tx?: Tx): Promise<StoredRoutineItem | null>;
  findItemByPlanAndDish(planId: string, dishId: string, tx?: Tx): Promise<StoredRoutineItem | null>;
  insertItem(input: InsertRoutineItemInput, tx: Tx): Promise<StoredRoutineItem>;
  findItemWithPlanForUser(
    accountId: string,
    itemId: string,
    tx: Tx,
  ): Promise<RoutineItemWithPlan | null>;
  updateItemPrepDate(
    accountId: string,
    itemId: string,
    prepDate: string,
    tx: Tx,
  ): Promise<StoredRoutineItem | null>;
  deleteItemForUser(accountId: string, itemId: string, tx: Tx): Promise<boolean>;
  listActivePlansWithItems(
    accountId: string,
    minEndDate: string,
  ): Promise<readonly RoutinePlanDto[]>;
}

export interface RoutinePlanServiceDeps {
  readonly dbClient: DatabaseClient;
  readonly store: RoutinePlanStore;
  readonly clock?: () => Date;
}

/**
 * Owns routine plan creation, candidate item scheduling, and active plan queries
 * (UC05, RN11, RN12, P05, S2).
 */
export class RoutinePlanService {
  private readonly dbClient: DatabaseClient;
  private readonly store: RoutinePlanStore;
  private readonly clock: () => Date;

  constructor(deps: RoutinePlanServiceDeps) {
    this.dbClient = deps.dbClient;
    this.store = deps.store;
    this.clock = deps.clock ?? (() => new Date());
  }

  async createPlan(
    accountId: string,
    input: CreatePlanInput,
    idempotencyKey: string,
  ): Promise<RoutinePlanDto> {
    if (!isValidIsoDate(input.startDate)) {
      throw new ProblemError(
        validationProblem('A data de início do plano deve estar no formato YYYY-MM-DD válido.', [
          { field: 'startDate', message: 'Data calendário inválida.' },
        ]),
      );
    }

    const now = this.clock();

    const outcome = await this.dbClient.withTransaction((tx) =>
      executeIdempotentHttpMutation<RoutinePlanDto>({
        store: this.store,
        tx,
        accountId,
        idempotencyKey,
        endpoint: 'POST /v1/plans',
        payload: { id: input.id, period: input.period, startDate: input.startDate },
        now,
        execute: async () => {
          // Serialize overlap checks per account after the per-key idempotency lock to avoid races.
          await this.store.acquirePlanLock(accountId, tx);

          const existingById = await this.store.findPlanById(input.id, tx);
          if (existingById) {
            throw new ProblemError(
              businessRuleProblem('Já existe um plano de rotina com o identificador informado.'),
            );
          }

          const endDate = computePlanEndDate(input.startDate, input.period);
          const overlapping = await this.store.findOverlappingPlan(
            accountId,
            input.startDate,
            endDate,
            tx,
          );
          if (overlapping) {
            throw new ProblemError(
              businessRuleProblem(
                'O período informado sobrepõe outro plano de rotina já existente.',
              ),
            );
          }

          const created = await this.store.insertPlan(
            {
              id: input.id,
              userId: accountId,
              period: input.period,
              startDate: input.startDate,
              endDate,
              createdAt: now,
            },
            tx,
          );

          return {
            statusCode: 201,
            body: {
              id: created.id,
              period: created.period,
              startDate: created.startDate,
              items: [],
              shoppingList: null,
            },
          };
        },
      }),
    );

    return outcome.body;
  }

  async createRoutineItem(
    accountId: string,
    planId: string,
    input: CreateRoutineItemInput,
    idempotencyKey: string,
  ): Promise<RoutineItemDto> {
    if (!isValidIsoDate(input.prepDate)) {
      throw new ProblemError(
        validationProblem('A data de preparo deve estar no formato YYYY-MM-DD válido.', [
          { field: 'prepDate', message: 'Data calendário inválida.' },
        ]),
      );
    }

    const now = this.clock();

    const outcome = await this.dbClient.withTransaction((tx) =>
      executeIdempotentHttpMutation<RoutineItemDto>({
        store: this.store,
        tx,
        accountId,
        idempotencyKey,
        endpoint: `POST /v1/plans/${planId}/items`,
        payload: { planId, id: input.id, dishId: input.dishId, prepDate: input.prepDate },
        now,
        execute: async () => {
          await this.store.acquirePlanLock(accountId, tx);

          const plan = await this.store.findPlanByIdForUser(accountId, planId, tx);
          if (!plan) {
            throw new ProblemError(notFoundProblem('Plano de rotina não encontrado.'));
          }

          if (!isDateWithinRange(input.prepDate, plan.startDate, plan.endDate)) {
            throw new ProblemError(
              businessRuleProblem('A data de preparo deve estar dentro do período do plano.'),
            );
          }

          // S2 / RN11: Candidate status is verified strictly inside routine without importing catalog.
          const candidate = await this.store.findCandidateByDishForUser(
            accountId,
            input.dishId,
            tx,
          );
          if (!candidate) {
            throw new ProblemError(
              businessRuleProblem(
                'Apenas pratos aprovados como candidatos podem ser adicionados ao plano.',
              ),
            );
          }

          const duplicateDish = await this.store.findItemByPlanAndDish(planId, input.dishId, tx);
          if (duplicateDish) {
            throw new ProblemError(
              businessRuleProblem('Este prato já está incluído neste plano de rotina.'),
            );
          }

          const existingById = await this.store.findItemById(input.id, tx);
          if (existingById) {
            throw new ProblemError(
              businessRuleProblem('Já existe um item de rotina com o identificador informado.'),
            );
          }

          const created = await this.store.insertItem(
            {
              id: input.id,
              planId,
              userId: accountId,
              dishId: input.dishId,
              prepDate: input.prepDate,
              status: 'planned',
              createdAt: now,
            },
            tx,
          );

          return {
            statusCode: 201,
            body: {
              id: created.id,
              dishId: created.dishId,
              prepDate: created.prepDate,
              status: created.status,
            },
          };
        },
      }),
    );

    return outcome.body;
  }

  async listActivePlans(
    accountId: string,
    referenceNow?: Date,
  ): Promise<readonly RoutinePlanDto[]> {
    // Include plans ending at or after today(UTC) - 1 day to tolerate client timezone offsets behind UTC.
    const minEndDate = utcDateMinusDays(referenceNow ?? this.clock(), 1);
    return this.store.listActivePlansWithItems(accountId, minEndDate);
  }
}
