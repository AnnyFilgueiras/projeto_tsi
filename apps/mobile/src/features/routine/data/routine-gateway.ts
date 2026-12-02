import type { HttpClient } from '../../../core/network/http-client';
import { HttpError, NetworkUnavailableError } from '../../../core/network/http-errors';
import type { SessionGate } from '../../../core/network/session';
import type {
  CreatedPlanPayload,
  RoutineGateway,
  RoutineGatewayResult,
  RoutineItemRecord,
} from '../domain/routine-types';

export interface RoutineGatewayDeps {
  readonly http: HttpClient;
  readonly sessions: Pick<SessionGate, 'requireSession'>;
}

/**
 * Online routine endpoints (`POST /v1/plans`, `POST /v1/plans/{planId}/items`) over `HttpClient`.
 * Translates transport failures into typed `offline`/`rejected`/`failed` values so `domain/` never
 * imports `core/network` or throws raw HTTP errors to callers (A4, ADR-008 Stage 1).
 */
export function createRoutineGateway({ http, sessions }: RoutineGatewayDeps): RoutineGateway {
  return {
    createPlan: (input, idempotencyKey) =>
      attempt(async (): Promise<CreatedPlanPayload> => {
        await sessions.requireSession();
        const response = await http.call('createPlan', {
          body: input,
          header: { 'Idempotency-Key': idempotencyKey },
        });
        if (!response.data) throw new Error('createPlan answered without a body.');
        return {
          id: response.data.id,
          period: response.data.period,
          startDate: response.data.startDate,
        };
      }),

    createRoutineItem: (planId, input, idempotencyKey) =>
      attempt(async (): Promise<RoutineItemRecord> => {
        await sessions.requireSession();
        const response = await http.call('createRoutineItem', {
          path: { planId },
          body: input,
          header: { 'Idempotency-Key': idempotencyKey },
        });
        if (!response.data) throw new Error('createRoutineItem answered without a body.');
        return {
          id: response.data.id,
          dishId: response.data.dishId,
          prepDate: response.data.prepDate,
          status: response.data.status,
        };
      }),
  };
}

async function attempt<T>(work: () => Promise<T>): Promise<RoutineGatewayResult<T>> {
  try {
    return { status: 'ok', value: await work() };
  } catch (error) {
    if (error instanceof NetworkUnavailableError) {
      return { status: 'offline' };
    }
    if (error instanceof HttpError) {
      // Treat 5xx and 429 as retryable unavailability, matching DirectOnlineOperationEnqueuer.
      if (error.status >= 500 || error.status === 429) {
        return { status: 'offline' };
      }
      return { status: 'rejected', statusCode: error.status, problem: error.problem };
    }
    return { status: 'failed' };
  }
}
