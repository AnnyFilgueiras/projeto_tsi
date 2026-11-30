import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuard } from '../../../shared/auth.js';
import {
  ProblemError,
  unauthenticatedProblem,
  validationProblem,
} from '../../../shared/problem.js';
import { isValidIsoDate } from './date-utils.js';
import type { RoutinePlanService } from './plan-service.js';

const uuidSchema = z.string().uuid();
const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, 'Data calendário inválida (formato esperado: YYYY-MM-DD).');

const createPlanBodySchema = z
  .object({
    id: uuidSchema,
    period: z.enum(['week', 'fortnight']),
    startDate: isoDateSchema,
  })
  .strict();

const planIdParamsSchema = z.object({
  planId: uuidSchema,
});

const createRoutineItemBodySchema = z
  .object({
    id: uuidSchema,
    dishId: uuidSchema,
    prepDate: isoDateSchema,
  })
  .strict();

function requireIdempotencyKeyHeader(request: FastifyRequest): string {
  const raw = request.headers['idempotency-key'];
  const headerValue = Array.isArray(raw) ? raw[0] : raw;
  const parsed = uuidSchema.safeParse(headerValue);
  if (!parsed.success) {
    throw new ProblemError(
      validationProblem('O cabeçalho Idempotency-Key (UUID válido) é obrigatório.', [
        { field: 'Idempotency-Key', message: 'UUID inválido ou ausente.' },
      ]),
    );
  }
  return parsed.data;
}

export interface RoutineRoutesDeps {
  readonly planService: RoutinePlanService;
  readonly authGuard: AuthGuard;
}

export function registerRoutineRoutes(app: FastifyInstance, deps: RoutineRoutesDeps): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/v1/plans',
    {
      preHandler: deps.authGuard.requireAuth,
      schema: {
        body: createPlanBodySchema,
      },
    },
    async (request, reply) => {
      const principal = request.auth;
      if (!principal) {
        throw new ProblemError(unauthenticatedProblem());
      }

      const idempotencyKey = requireIdempotencyKeyHeader(request);
      const plan = await deps.planService.createPlan(
        principal.accountId,
        request.body,
        idempotencyKey,
      );

      return reply.code(201).send(plan);
    },
  );

  typedApp.post(
    '/v1/plans/:planId/items',
    {
      preHandler: deps.authGuard.requireAuth,
      schema: {
        params: planIdParamsSchema,
        body: createRoutineItemBodySchema,
      },
    },
    async (request, reply) => {
      const principal = request.auth;
      if (!principal) {
        throw new ProblemError(unauthenticatedProblem());
      }

      const idempotencyKey = requireIdempotencyKeyHeader(request);
      const item = await deps.planService.createRoutineItem(
        principal.accountId,
        request.params.planId,
        request.body,
        idempotencyKey,
      );

      return reply.code(201).send(item);
    },
  );
}
