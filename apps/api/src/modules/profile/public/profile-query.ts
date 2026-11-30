import type { AllergenCode } from '@panelada/allergen-rules/rules';

/**
 * Public non-sensitive profile read facade (P06).
 * Exposes culinary preferences, reminders, pantry, utensils, and fixed restriction
 * metadata without exposing user dietary restrictions (A05).
 */
export interface ProfilePantryAndUtensils {
  readonly pantryIngredientIds: readonly string[];
  readonly utensilIds: readonly string[];
}

export const REMINDER_TYPES = ['purchase', 'preparation'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const REMINDER_MOMENTS = ['on_day', 'day_before', 'two_days_before'] as const;
export type ReminderMoment = (typeof REMINDER_MOMENTS)[number];

export const DEFAULT_REMINDER_TIME = '09:00';

export interface ProfileRemindersDto {
  readonly active: boolean;
  readonly types: readonly ReminderType[];
  readonly frequency: readonly ReminderMoment[];
  readonly time: string;
}

/**
 * Default reminder preferences returned for accounts before any `reminders.set` operation
 * (US08, RN13, RNF07, ADR-009).
 */
export const DEFAULT_PROFILE_REMINDERS: ProfileRemindersDto = {
  active: false,
  types: ['preparation'],
  frequency: ['on_day'],
  time: DEFAULT_REMINDER_TIME,
};

export interface ProfileSummaryDto {
  readonly name?: string;
  readonly culinaryPreferences: readonly string[];
  readonly reminders: ProfileRemindersDto;
}

export interface RestrictionTypeDto {
  readonly code: AllergenCode;
  readonly name: string;
  readonly associatedAllergens: readonly AllergenCode[];
}

export interface ProfileQueryPort {
  getPreferences(accountId: string): Promise<readonly string[]>;
  getPantryAndUtensils(accountId: string): Promise<ProfilePantryAndUtensils>;
  getProfileSummary(accountId: string): Promise<ProfileSummaryDto>;
  listRestrictionTypes(): Promise<readonly RestrictionTypeDto[]>;
}
