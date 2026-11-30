import { ALLERGEN_CODES, type AllergenCode } from '@panelada/allergen-rules/rules';
import { z } from 'zod';
import type { components } from '../../../shared/openapi.generated.js';
import type {
  OperationApplier,
  OperationApplyContext,
  OperationApplyResult,
  OperationEnvelope,
} from '../../../shared/operation-applier.js';
import { businessRuleProblem, ProblemError } from '../../../shared/problem.js';
import { REMINDER_MOMENTS, REMINDER_TYPES } from '../public/profile-query.js';
import type { ProfileService } from './service.js';

type RemindersPayloadContract = components['schemas']['RemindersPayload'];

const allergenCodeSchema = z.enum(ALLERGEN_CODES);
const REMINDER_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const registerRestrictionPayloadSchema = z
  .object({
    restrictionType: allergenCodeSchema,
    consentAt: z.string().datetime({ offset: true }),
  })
  .strict();

const revokeRestrictionPayloadSchema = z
  .object({
    restrictionType: allergenCodeSchema,
  })
  .strict();

const remindersPayloadSchema: z.ZodType<RemindersPayloadContract> = z
  .object({
    active: z.boolean(),
    types: z.array(z.enum(REMINDER_TYPES)),
    frequency: z
      .array(z.enum(REMINDER_MOMENTS))
      .min(1)
      .refine((items) => new Set(items).size === items.length, {
        message: 'Reminder frequency moments must be unique.',
      }),
    time: z.string().regex(REMINDER_TIME_REGEX),
  })
  .strict();

function invalidRestrictionPayloadResult(): OperationApplyResult {
  // A13 / A05: Never echo invalid restrictionType values into Problem details or logs.
  return {
    status: 'rejected',
    error: businessRuleProblem(
      'Operação de restrição alimentar inválida: informe um código do vocabulário controlado e consentAt em ISO 8601 quando obrigatório.',
    ),
  };
}

function invalidRemindersPayloadResult(): OperationApplyResult {
  return {
    status: 'rejected',
    error: businessRuleProblem(
      'Configuração de lembretes inválida: informe tipos válidos, ao menos um momento sem repetição e horário no formato HH:MM (00:00 a 23:59).',
    ),
  };
}

/**
 * Creates `OperationApplier` handlers for `restriction.register`, `restriction.revoke`,
 * and `reminders.set` (P01, RN09, RN13, ADR-009).
 */
export function createProfileAppliers(
  profileService: ProfileService,
): readonly [
  OperationApplier<'restriction.register'>,
  OperationApplier<'restriction.revoke'>,
  OperationApplier<'reminders.set'>,
] {
  const registerApplier: OperationApplier<'restriction.register'> = {
    operationType: 'restriction.register',
    async apply(
      operation: OperationEnvelope<'restriction.register'>,
      context: OperationApplyContext,
    ): Promise<OperationApplyResult> {
      const parsed = registerRestrictionPayloadSchema.safeParse(operation.payload);
      if (!parsed.success) {
        return invalidRestrictionPayloadResult();
      }

      const restrictionType: AllergenCode = parsed.data.restrictionType;
      const consentAt = new Date(parsed.data.consentAt);
      if (Number.isNaN(consentAt.getTime())) {
        return invalidRestrictionPayloadResult();
      }

      try {
        await profileService.registerRestriction(
          context.accountId,
          restrictionType,
          consentAt,
          context.tx,
        );
        return { status: 'confirmed' };
      } catch (error: unknown) {
        // OpenAPI contract: per-item domain rejections must not abort the entire sync batch.
        if (error instanceof ProblemError) {
          return { status: 'rejected', error: error.problem };
        }
        throw error;
      }
    },
  };

  const revokeApplier: OperationApplier<'restriction.revoke'> = {
    operationType: 'restriction.revoke',
    async apply(
      operation: OperationEnvelope<'restriction.revoke'>,
      context: OperationApplyContext,
    ): Promise<OperationApplyResult> {
      const parsed = revokeRestrictionPayloadSchema.safeParse(operation.payload);
      if (!parsed.success) {
        return invalidRestrictionPayloadResult();
      }

      await profileService.revokeRestriction(
        context.accountId,
        parsed.data.restrictionType,
        context.tx,
      );
      return { status: 'confirmed' };
    },
  };

  const remindersApplier: OperationApplier<'reminders.set'> = {
    operationType: 'reminders.set',
    async apply(
      operation: OperationEnvelope<'reminders.set'>,
      context: OperationApplyContext,
    ): Promise<OperationApplyResult> {
      const parsed = remindersPayloadSchema.safeParse(operation.payload);
      if (!parsed.success) {
        return invalidRemindersPayloadResult();
      }

      try {
        await profileService.setReminders(context.accountId, parsed.data, context.tx);
        return { status: 'confirmed' };
      } catch (error: unknown) {
        // OpenAPI contract: per-item domain rejections must not abort the entire sync batch.
        if (error instanceof ProblemError) {
          return { status: 'rejected', error: error.problem };
        }
        throw error;
      }
    },
  };

  return [registerApplier, revokeApplier, remindersApplier] as const;
}
