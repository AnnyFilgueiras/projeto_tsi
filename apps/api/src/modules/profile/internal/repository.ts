import { isAllergenCode } from '@panelada/allergen-rules/rules';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Tx } from '../../../shared/tx.js';
import {
  DEFAULT_PROFILE_REMINDERS,
  DEFAULT_REMINDER_TIME,
  type ProfileRemindersDto,
  type ProfileSummaryDto,
  type ReminderMoment,
  type ReminderType,
  type RestrictionTypeDto,
} from '../public/profile-query.js';
import { profileRestrictions, profileRestrictionTypes, profileUsers } from './schema.js';
import type { ProfileStore, StoredUserRestriction } from './service.js';

const REMINDER_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function isReminderType(value: unknown): value is ReminderType {
  return value === 'purchase' || value === 'preparation';
}

function isReminderMoment(value: unknown): value is ReminderMoment {
  return value === 'on_day' || value === 'day_before' || value === 'two_days_before';
}

/**
 * Drizzle repository strictly scoped to `profile_*` tables (S8, T01).
 */
export class DrizzleProfileRepository implements ProfileStore {
  constructor(private readonly db: NodePgDatabase) {}

  async createProfile(accountId: string, tx: Tx): Promise<void> {
    await tx
      .insert(profileUsers)
      .values({
        id: accountId,
        culinaryPreferences: [],
      })
      .onConflictDoNothing({ target: profileUsers.id });
  }

  async deleteData(accountId: string, tx: Tx): Promise<void> {
    await tx.delete(profileRestrictions).where(eq(profileRestrictions.userId, accountId));
    await tx.delete(profileUsers).where(eq(profileUsers.id, accountId));
  }

  async lockUserForUpdate(accountId: string, tx: Tx): Promise<boolean> {
    const rows = await tx
      .select({ id: profileUsers.id })
      .from(profileUsers)
      .where(eq(profileUsers.id, accountId))
      .for('update');
    return rows.length > 0;
  }

  async updatePreferences(accountId: string, cuisineIds: readonly string[]): Promise<boolean> {
    const updated = await this.db
      .update(profileUsers)
      .set({
        culinaryPreferences: [...cuisineIds],
        updatedAt: new Date(),
      })
      .where(eq(profileUsers.id, accountId))
      .returning({ id: profileUsers.id });
    return updated.length > 0;
  }

  async updateReminders(
    accountId: string,
    reminders: ProfileRemindersDto,
    updatedAt: Date,
    tx: Tx,
  ): Promise<boolean> {
    const updated = await tx
      .update(profileUsers)
      .set({
        reminderActive: reminders.active,
        reminderTypes: [...reminders.types],
        reminderFrequency: [...reminders.frequency],
        reminderTime: reminders.time,
        updatedAt,
      })
      .where(eq(profileUsers.id, accountId))
      .returning({ id: profileUsers.id });
    return updated.length > 0;
  }

  async getPreferences(accountId: string): Promise<readonly string[]> {
    const rows = await this.db
      .select({ culinaryPreferences: profileUsers.culinaryPreferences })
      .from(profileUsers)
      .where(eq(profileUsers.id, accountId));
    return rows[0]?.culinaryPreferences ?? [];
  }

  async getProfileSummary(accountId: string): Promise<ProfileSummaryDto> {
    const [row] = await this.db
      .select({
        name: profileUsers.name,
        culinaryPreferences: profileUsers.culinaryPreferences,
        reminderActive: profileUsers.reminderActive,
        reminderTypes: profileUsers.reminderTypes,
        reminderFrequency: profileUsers.reminderFrequency,
        reminderTime: profileUsers.reminderTime,
      })
      .from(profileUsers)
      .where(eq(profileUsers.id, accountId))
      .limit(1);

    if (!row) {
      return {
        culinaryPreferences: [],
        reminders: DEFAULT_PROFILE_REMINDERS,
      };
    }

    const types = Array.isArray(row.reminderTypes)
      ? [...new Set(row.reminderTypes.filter(isReminderType))]
      : [...DEFAULT_PROFILE_REMINDERS.types];
    const validFrequency = Array.isArray(row.reminderFrequency)
      ? [...new Set(row.reminderFrequency.filter(isReminderMoment))]
      : [];
    const frequency =
      validFrequency.length > 0 ? validFrequency : [...DEFAULT_PROFILE_REMINDERS.frequency];
    const time = REMINDER_TIME_PATTERN.test(row.reminderTime)
      ? row.reminderTime
      : DEFAULT_REMINDER_TIME;

    return {
      ...(row.name !== null ? { name: row.name } : {}),
      culinaryPreferences: row.culinaryPreferences,
      reminders: {
        active: row.reminderActive,
        types,
        frequency,
        time,
      },
    };
  }

  async listRestrictionTypes(): Promise<readonly RestrictionTypeDto[]> {
    const rows = await this.db
      .select({
        code: profileRestrictionTypes.code,
        name: profileRestrictionTypes.name,
        associatedAllergens: profileRestrictionTypes.associatedAllergens,
      })
      .from(profileRestrictionTypes)
      .orderBy(asc(profileRestrictionTypes.code));

    return rows
      .filter((row) => isAllergenCode(row.code))
      .map((row) => ({
        code: row.code as RestrictionTypeDto['code'],
        name: row.name,
        associatedAllergens: row.associatedAllergens,
      }));
  }

  async listRestrictions(accountId: string, tx?: Tx): Promise<readonly StoredUserRestriction[]> {
    const executor = tx ?? this.db;
    const rows = await executor
      .select({
        id: profileRestrictions.id,
        userId: profileRestrictions.userId,
        encryptedType: profileRestrictions.encryptedType,
        iv: profileRestrictions.iv,
        authTag: profileRestrictions.authTag,
        keyVersion: profileRestrictions.keyVersion,
        consentAt: profileRestrictions.consentAt,
        createdAt: profileRestrictions.createdAt,
      })
      .from(profileRestrictions)
      .where(eq(profileRestrictions.userId, accountId))
      .orderBy(asc(profileRestrictions.createdAt), asc(profileRestrictions.id));

    return rows;
  }

  async insertRestriction(record: StoredUserRestriction, tx: Tx): Promise<void> {
    await tx.insert(profileRestrictions).values({
      id: record.id,
      userId: record.userId,
      encryptedType: record.encryptedType,
      iv: record.iv,
      authTag: record.authTag,
      keyVersion: record.keyVersion,
      consentAt: record.consentAt,
      createdAt: record.createdAt,
    });
  }

  async updateRestriction(record: StoredUserRestriction, tx: Tx): Promise<void> {
    await tx
      .update(profileRestrictions)
      .set({
        encryptedType: record.encryptedType,
        iv: record.iv,
        authTag: record.authTag,
        keyVersion: record.keyVersion,
        consentAt: record.consentAt,
      })
      .where(
        and(eq(profileRestrictions.id, record.id), eq(profileRestrictions.userId, record.userId)),
      );
  }

  async deleteRestrictionsByIds(
    accountId: string,
    restrictionIds: readonly string[],
    tx: Tx,
  ): Promise<void> {
    if (restrictionIds.length === 0) {
      return;
    }
    // RN09 / ADR-006: Physical DELETE — revoked dietary restrictions are never soft-deleted.
    await tx
      .delete(profileRestrictions)
      .where(
        and(
          eq(profileRestrictions.userId, accountId),
          inArray(profileRestrictions.id, [...restrictionIds]),
        ),
      );
  }
}
