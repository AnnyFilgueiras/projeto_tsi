import { z } from 'zod';
import type {
  OperationApplier,
  OperationApplyContext,
  OperationApplyResult,
  OperationEnvelope,
} from '../../../shared/operation-applier.js';
import { businessRuleProblem, notFoundProblem } from '../../../shared/problem.js';
import { isDateWithinRange, isValidIsoDate } from './date-utils.js';
import type { RoutinePlanStore } from './plan-service.js';

const reschedulePayloadSchema = z
  .object({
    itemId: z.string().uuid(),
    newDate: z.string().refine(isValidIsoDate, 'Data calendário inválida.'),
  })
  .strict();

const removeItemPayloadSchema = z
  .object({
    itemId: z.string().uuid(),
  })
  .strict();

export interface RoutineApplierDeps {
  readonly store: RoutinePlanStore;
}

/**
 * Creates `OperationApplier` handlers for `item.reschedule` and `item.remove`
 * (P01, UC05, RN12, RNF09, T01).
 */
export function createRoutineAppliers(
  deps: RoutineApplierDeps,
): readonly [OperationApplier<'item.reschedule'>, OperationApplier<'item.remove'>] {
  const rescheduleApplier: OperationApplier<'item.reschedule'> = {
    operationType: 'item.reschedule',
    async apply(
      operation: OperationEnvelope<'item.reschedule'>,
      context: OperationApplyContext,
    ): Promise<OperationApplyResult> {
      const parsed = reschedulePayloadSchema.safeParse(operation.payload);
      if (!parsed.success) {
        return {
          status: 'rejected',
          error: businessRuleProblem(
            'Operação de reagendamento inválida: informe um itemId (UUID) e uma data válida (YYYY-MM-DD).',
          ),
        };
      }

      const found = await deps.store.findItemWithPlanForUser(
        context.accountId,
        parsed.data.itemId,
        context.tx,
      );
      if (!found) {
        return {
          status: 'rejected',
          error: notFoundProblem('Item de rotina não encontrado.'),
        };
      }

      // RN12 / RNF09: Overdue items remain `planned` and reschedulable within their plan period.
      if (!isDateWithinRange(parsed.data.newDate, found.plan.startDate, found.plan.endDate)) {
        return {
          status: 'rejected',
          error: businessRuleProblem(
            'A nova data de preparo deve estar dentro do período do plano.',
          ),
        };
      }

      await deps.store.updateItemPrepDate(
        context.accountId,
        parsed.data.itemId,
        parsed.data.newDate,
        context.tx,
      );

      return { status: 'confirmed' };
    },
  };

  const removeApplier: OperationApplier<'item.remove'> = {
    operationType: 'item.remove',
    async apply(
      operation: OperationEnvelope<'item.remove'>,
      context: OperationApplyContext,
    ): Promise<OperationApplyResult> {
      const parsed = removeItemPayloadSchema.safeParse(operation.payload);
      if (!parsed.success) {
        return {
          status: 'rejected',
          error: businessRuleProblem(
            'Operação de remoção inválida: informe um itemId (UUID) válido.',
          ),
        };
      }

      const deleted = await deps.store.deleteItemForUser(
        context.accountId,
        parsed.data.itemId,
        context.tx,
      );
      if (!deleted) {
        return {
          status: 'rejected',
          error: notFoundProblem('Item de rotina não encontrado.'),
        };
      }

      return { status: 'confirmed' };
    },
  };

  return [rescheduleApplier, removeApplier] as const;
}
