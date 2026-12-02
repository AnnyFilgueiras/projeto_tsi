import type { FastifyInstance } from 'fastify';
import type { DatabaseClient } from '../../../db/client.js';
import type { AuthGuard } from '../../../shared/auth.js';
import type { OperationApplier } from '../../../shared/operation-applier.js';
import { createRoutineAppliers } from '../internal/applier.js';
import { RoutinePlanService } from '../internal/plan-service.js';
import { DrizzleRoutineRepository } from '../internal/repository.js';
import { registerRoutineRoutes } from '../internal/routes.js';
import { RoutineSuggestionService } from '../internal/service.js';
import type { RoutinePublicPort } from './routine-public.js';

export interface CreateRoutineModuleDeps {
  readonly dbClient: DatabaseClient;
  readonly authGuard: AuthGuard;
  readonly clock?: () => Date;
}

export interface RoutineModule {
  readonly publicPort: RoutinePublicPort;
  readonly appliers: readonly OperationApplier[];
  registerRoutes(app: FastifyInstance): void;
}

/**
 * Composition root factory for the routine module (ADR-002, P01, P06, RN11, RN12).
 */
export function createRoutineModule(deps: CreateRoutineModuleDeps): RoutineModule {
  const repository = new DrizzleRoutineRepository(deps.dbClient.db);
  const suggestionService = new RoutineSuggestionService({
    dbClient: deps.dbClient,
    store: repository,
    clock: deps.clock,
  });
  const planService = new RoutinePlanService({
    dbClient: deps.dbClient,
    store: repository,
    clock: deps.clock,
  });

  const publicPort: RoutinePublicPort = {
    getSuggestionExclusions: (accountId, sessionKey) =>
      suggestionService.getSuggestionExclusions(accountId, sessionKey),
    registerPresentedSuggestions: (accountId, dishIds, sessionKey) =>
      suggestionService.registerPresentedSuggestions(accountId, dishIds, sessionKey),
    approveSuggestion: (accountId, suggestionId, idempotencyKey) =>
      suggestionService.approveSuggestion(accountId, suggestionId, idempotencyKey),
    discardSuggestion: (accountId, suggestionId, sessionKey, idempotencyKey) =>
      suggestionService.discardSuggestion(accountId, suggestionId, sessionKey, idempotencyKey),
    listCandidateSuggestions: (accountId) => suggestionService.listCandidateSuggestions(accountId),
    listActivePlans: (accountId, referenceNow) =>
      planService.listActivePlans(accountId, referenceNow),
    completeDish: (accountId, input, tx) => repository.completeDish(accountId, input, tx),
    deleteData: (accountId, tx) => repository.deleteData(accountId, tx),
  };

  return {
    publicPort,
    appliers: createRoutineAppliers({ store: repository }),
    registerRoutes(app: FastifyInstance): void {
      registerRoutineRoutes(app, {
        planService,
        authGuard: deps.authGuard,
      });
    },
  };
}

export type {
  PlanPeriod,
  RoutineItemDto,
  RoutineItemStatus,
  RoutinePlanDto,
  RoutinePublicPort,
  SuggestionExclusions,
  SuggestionRecord,
  SuggestionStatus,
} from './routine-public.js';
