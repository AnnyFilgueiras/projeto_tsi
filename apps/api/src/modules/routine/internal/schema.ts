import { sql } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// `cooked`: an approved candidate whose dish was rated afterwards (UC10, #183). It leaves the
// download set but keeps `decided_at`, and the partial unique index below ignores it, so the same
// dish can be approved again later.
export type SuggestionStatus = 'presented' | 'candidate' | 'discarded' | 'cooked';
export type PlanPeriod = 'week' | 'fortnight';
export type RoutineItemStatus = 'planned' | 'completed';

// S8: routine_* Drizzle table definitions live exclusively inside modules/routine/internal.
export const routineSuggestions = pgTable(
  'routine_suggestions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull(),
    dishId: uuid('dish_id').notNull(),
    status: text('status').$type<SuggestionStatus>().notNull(),
    sessionKey: text('session_key').notNull(),
    presentedAt: timestamp('presented_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [
    index('routine_suggestions_user_status_idx').on(table.userId, table.status),
    index('routine_suggestions_user_session_idx').on(table.userId, table.sessionKey),
    uniqueIndex('routine_suggestions_user_dish_candidate_uidx')
      .on(table.userId, table.dishId)
      .where(sql`${table.status} = 'candidate'`),
  ],
);

// P05: Module-owned Idempotency-Key table for online routine HTTP mutations (90-day TTL).
export const routineIdempotencyKeys = pgTable(
  'routine_idempotency_keys',
  {
    accountId: uuid('account_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    endpoint: text('endpoint').notNull(),
    payloadHash: text('payload_hash').notNull(),
    statusCode: integer('status_code').notNull(),
    responseBody: jsonb('response_body'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'routine_idempotency_keys_pk',
      columns: [table.accountId, table.idempotencyKey],
    }),
    index('routine_idempotency_keys_expires_at_idx').on(table.expiresAt),
  ],
);

// UC05 / RN12: end_date stays internal for overlap and active-plan filtering; the OpenAPI RoutinePlan omits it.
export const routinePlans = pgTable(
  'routine_plans',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id').notNull(),
    period: text('period').$type<PlanPeriod>().notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('routine_plans_user_dates_idx').on(table.userId, table.startDate, table.endDate),
  ],
);

// UC05 / RN12: At most one routine item per dish inside a given plan; multiple dishes on the same day are allowed.
export const routineItems = pgTable(
  'routine_items',
  {
    id: uuid('id').primaryKey(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => routinePlans.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    dishId: uuid('dish_id').notNull(),
    prepDate: date('prep_date', { mode: 'string' }).notNull(),
    status: text('status').$type<RoutineItemStatus>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('routine_items_plan_dish_uidx').on(table.planId, table.dishId),
    index('routine_items_user_id_idx').on(table.userId),
    index('routine_items_plan_prep_date_idx').on(table.planId, table.prepDate, table.id),
  ],
);
