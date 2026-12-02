import type { KitchenNews } from './kitchen-news';
import type { RegisterRestrictions } from '../../features/profile/domain/register-restrictions';
import type { RevokeRestriction } from '../../features/profile/domain/revoke-restriction';
import type { SavePreferencesResult } from '../../features/profile/domain/save-culinary-preferences';
import type { DishCompletionListener } from '../../features/progress/domain/register-rating';
import type { CookingStateRepository } from '../../features/recipe/data/cooking-state-repository';
import type { RoutineItemCompletion } from '../../features/routine/data/routine-item-completion';
import type { CandidateRemoval } from '../../features/suggestions/data/candidate-removal';
import type { PlannedItemsSource } from '../../features/reminders/domain/sync-reminders';
import type { RoutinePlanView } from '../../features/routine/domain/routine-types';
import type { SuggestionRound } from '../../features/suggestions/domain/suggestion-round';

/*
 * Ports between features (A1: no feature imports another). Only the composition root wires them
 * (A8); they live apart from `index.ts` so the journey test can wire its fakes the same way.
 */

/** "Quero cozinhar" puts a dot on the Kitchen tab (§1.1 rule 4). */
export function approvalMarksKitchenNews(
  round: SuggestionRound,
  news: KitchenNews,
): SuggestionRound {
  return {
    ...round,
    approveSuggestion: async (suggestionId) => {
      const outcome = await round.approveSuggestion(suggestionId);
      if (outcome === 'done') news.mark();
      return outcome;
    },
  };
}

interface ProfileChanges {
  readonly registerRestrictions: RegisterRestrictions;
  readonly revokeRestriction: RevokeRestriction;
  readonly savePreferences: (cuisineIds: readonly string[]) => Promise<SavePreferencesResult>;
}

/**
 * A restriction or preference change makes the Discover round stale (RN08, RN10); the tab
 * fetches again the next time it gains focus. Invalidating after a failed attempt only costs one
 * extra request, so it runs whatever the outcome.
 */
export function profileChangesInvalidate<T extends ProfileChanges>(
  profile: T,
  round: Pick<SuggestionRound, 'invalidate'>,
): T {
  const after = async <R>(change: Promise<R>): Promise<R> => {
    try {
      return await change;
    } finally {
      round.invalidate();
    }
  };
  return {
    ...profile,
    registerRestrictions: (input) => after(profile.registerRestrictions(input)),
    revokeRestriction: (input) => after(profile.revokeRestriction(input)),
    savePreferences: (cuisineIds) => after(profile.savePreferences(cuisineIds)),
  };
}

interface DishCompletionEffects {
  readonly cooking: Pick<CookingStateRepository, 'finish'>;
  readonly candidates: Pick<CandidateRemoval, 'removeByDish'>;
  readonly routineItems: Pick<RoutineItemCompletion, 'complete'>;
  readonly onRoutineChanged: () => void;
}

/**
 * A saved rating ends "em preparo" (#86), takes the dish out of Candidatas and completes the plan
 * item it was tied to (#183), mirroring what the server already applied. Each feature writes its
 * own table (A3), so the steps run apart: one failing must not leave the others stale, and the
 * next pull fixes whatever was missed.
 */
export function completionUpdatesKitchenAndPlan(
  effects: DishCompletionEffects,
): DishCompletionListener {
  const attempt = async (step: () => Promise<void>) => {
    try {
      await step();
    } catch {
      // Cosmetic and self-healing: the rating itself is already saved on the server.
    }
  };
  return {
    onDishCompleted: async (dishId, itemId) => {
      await attempt(() => effects.cooking.finish(dishId));
      await attempt(() => effects.candidates.removeByDish(dishId));
      if (itemId === null) return;
      await attempt(() => effects.routineItems.complete(itemId));
      // Reminders skip completed items (ADR-009).
      effects.onRoutineChanged();
    },
  };
}

/** Every routine item, whatever its plan, as ReminderScheduler input (it skips completed ones). */
export function routineItemsForReminders(
  listPlans: () => Promise<readonly RoutinePlanView[]>,
): PlannedItemsSource {
  return {
    list: async () =>
      (await listPlans()).flatMap((plan) =>
        plan.items.map((item) => ({
          itemId: item.id,
          dishName: item.dishName,
          prepDate: item.prepDate,
          status: item.status,
        })),
      ),
  };
}
