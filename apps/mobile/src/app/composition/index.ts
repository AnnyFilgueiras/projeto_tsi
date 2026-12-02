import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import Constants from 'expo-constants';
import { getRandomBytes } from 'expo-crypto';
import { Linking } from 'react-native';
import { clearAccountCopy, hasAccountCopy } from '../../core/local-db/account-copy';
import type { LocalDatabase } from '../../core/local-db/local-database';
import { LOCAL_MIGRATIONS } from '../../core/local-db/migrations';
import { runMigrations } from '../../core/local-db/migrator';
import { createSecureStoreDatabaseKeyStore } from '../../core/local-db/secure-store-database-key-adapter';
import {
  deleteSqlCipherDatabase,
  LocalDatabaseUnreadableError,
  openSqlCipherDatabase,
} from '../../core/local-db/sqlcipher-database';
import { createFetchHttpClient } from '../../core/network/fetch-http-client-adapter';
import type { HttpClient } from '../../core/network/http-client';
import { createSecureStoreTokenStore } from '../../core/network/secure-store-token-adapter';
import { HttpError, NetworkUnavailableError } from '../../core/network/http-errors';
import { createSessionGate, type SessionGate } from '../../core/network/session';
import { createFileSystemPhotoManager } from '../../core/photos/file-system-photo-manager-adapter';
import type { PhotoManager } from '../../core/photos/photo-manager';
import { createDirectOnlineOperationEnqueuer } from '../../core/sync/direct-online-operation-enqueuer-adapter';
import {
  createDownloadSetSync,
  withDownloadSetFollowUp,
  type DownloadSetSync,
} from '../../core/sync/download-set-sync';
import { createUuidV7Generator } from '../../core/sync/id-generator';
import type { OperationEnqueuer } from '../../core/sync/operation-enqueuer';
import { createSuggestionsGateway } from '../../features/suggestions/data/suggestions-gateway';
import { createCandidateRemoval } from '../../features/suggestions/data/candidate-removal';
import { createSuggestionsLocalStore } from '../../features/suggestions/data/suggestions-local-store';
import {
  createSuggestionRound,
  type SuggestionRound,
} from '../../features/suggestions/domain/suggestion-round';
import {
  createOnboardingRepository,
  type OnboardingRepository,
} from '../../features/profile/data/onboarding-repository';
import { createPreferencesRepository } from '../../features/profile/data/preferences-repository';
import { createProfileRepository } from '../../features/profile/data/profile-repository';
import {
  createReminderConfigReader,
  remindersProjectors,
} from '../../features/profile/data/reminder-config-reader';
import { restrictionProjectors } from '../../features/profile/data/restriction-repository';
import {
  createRegisterRestrictions,
  type RegisterRestrictions,
} from '../../features/profile/domain/register-restrictions';
import type { ProfileSnapshot } from '../../features/profile/domain/profile-snapshot';
import {
  createRevokeRestriction,
  type RevokeRestriction,
} from '../../features/profile/domain/revoke-restriction';
import {
  createSaveCulinaryPreferences,
  type CuisineOption,
  type SaveCulinaryPreferences,
  type SavePreferencesResult,
} from '../../features/profile/domain/save-culinary-preferences';
import { createProgressRepository } from '../../features/progress/data/progress-repository';
import { projectRatingRegistered } from '../../features/progress/data/rating-repository';
import type {
  ProgressModelSource,
  ProgressSnapshotSource,
} from '../../features/progress/domain/progress-model';
import {
  loadRatingContext,
  type RatingContext,
} from '../../features/progress/domain/rating-context';
import {
  createRegisterRating,
  type RegisterRating,
} from '../../features/progress/domain/register-rating';
import { createCandidatesReader } from '../../features/recipe/data/candidates-reader';
import { createCookingStateRepository } from '../../features/recipe/data/cooking-state-repository';
import { createRecipeRepository } from '../../features/recipe/data/recipe-repository';
import { createRecipeFeature, type RecipeFeature } from '../../features/recipe/domain';
import { createExpoReminderNotifier } from '../../features/reminders/data/notification-adapter';
import { formatReminderSummary } from '../../features/reminders/domain/reminder-summary';
import {
  createSetReminders,
  type ReminderChoice,
  type SetReminders,
} from '../../features/reminders/domain/set-reminders';
import {
  createSyncReminders,
  type SyncReminders,
} from '../../features/reminders/domain/sync-reminders';
import { createRoutineCandidatesReader } from '../../features/routine/data/routine-candidates-reader';
import { createRoutineGateway } from '../../features/routine/data/routine-gateway';
import { createRoutineItemCompletion } from '../../features/routine/data/routine-item-completion';
import {
  createRoutineRepository,
  routineProjectors,
} from '../../features/routine/data/routine-repository';
import {
  createAddRoutineItem,
  type AddRoutineItem,
} from '../../features/routine/domain/add-routine-item';
import { createCreatePlan, type CreatePlan } from '../../features/routine/domain/create-plan';
import {
  createLoadCurrentPlan,
  type LoadCurrentPlan,
} from '../../features/routine/domain/load-current-plan';
import {
  createRemoveRoutineItem,
  type RemoveRoutineItem,
} from '../../features/routine/domain/remove-routine-item';
import {
  createRescheduleRoutineItem,
  type RescheduleRoutineItem,
} from '../../features/routine/domain/reschedule-routine-item';
import type { PlanCandidate, RoutinePlanView } from '../../features/routine/domain/routine-types';
import { toLocalIsoDate } from '../../features/routine/domain/plan-dates';
import { readMobileConfig, type MobileConfig } from './config';
import {
  approvalMarksKitchenNews,
  completionUpdatesKitchenAndPlan,
  profileChangesInvalidate,
  routineItemsForReminders,
} from './feature-ports';
import { createKitchenNews, type KitchenNews } from './kitchen-news';
import { createSessionRecovery, type SessionNotice } from './session-recovery';

/**
 * Single composition root for the mobile app (A8): the only place that instantiates concrete
 * adapters. Features receive ports through props or the dependencies context, never `new`.
 *
 * Stage 1 → Stage 2 (ADR-008): replace `createDirectOnlineOperationEnqueuer` below with the
 * Outbox enqueuer + Synchronizer. Nothing in `features/` changes.
 */
export interface MobileDependencies {
  readonly http: HttpClient;
  readonly sessions: SessionGate;
  /** "Sua sessão terminou" (#168): rises after the restart; tabs leave for onboarding. */
  readonly session: SessionNotice;
  readonly localDatabase: LocalDatabase;
  readonly operationEnqueuer: OperationEnqueuer;
  readonly downloadSet: DownloadSetSync;
  readonly photos: PhotoManager;
  readonly onboarding: OnboardingRepository;
  readonly profile: ProfileDependencies;
  /** Discover round, kept for the whole app session so discarded dishes stay gone (RN11). */
  readonly suggestions: SuggestionRound;
  /** LoadRecipe / StartCooking / saveStep (#80) and LoadKitchen for the Kitchen tab (#81). */
  readonly recipe: RecipeFeature;
  /** Routine plan & item use cases (UC05, RN12, ADR-008 Stage 1). */
  readonly routine: RoutineDependencies;
  /** Rating (#83), Celebration (#84) and Collection (#85): all offline-first reads of the local copy. */
  readonly progress: ProgressDependencies;
  /** Local preparation reminders (US08, ADR-009). */
  readonly reminders: ReminderDependencies;
  /** "News" dot on the Kitchen tab after an approval (§1.1 rule 4); memory only. */
  readonly kitchenNews: KitchenNews;
  /** Best-effort background refresh of the offline copy; never throws (offline is normal). */
  readonly syncInBackground: () => Promise<void>;
}

export interface RoutineDependencies {
  readonly createPlan: CreatePlan;
  readonly addItem: AddRoutineItem;
  readonly rescheduleItem: RescheduleRoutineItem;
  readonly removeItem: RemoveRoutineItem;
  readonly loadCurrentPlan: LoadCurrentPlan;
  /** Offline read port with `dishName` resolved, ready to feed ReminderScheduler (A1, A8). */
  readonly listPlans: () => Promise<readonly RoutinePlanView[]>;
  /** Offline read of `candidates_local` with cached `photoUri` for the "Adicionar prato" sheet. */
  readonly listCandidates: () => Promise<readonly PlanCandidate[]>;
}

export interface ReminderDependencies {
  /**
   * Cancels the pending reminders and schedules the next 14 days from the Plan and the settings.
   * Runs on start, on returning to the foreground and after every routine change; never throws.
   */
  readonly sync: SyncReminders;
  /** For the Reminders screen (#127): shows the system prompt when Android still allows it. */
  readonly requestPermission: () => Promise<boolean>;
  readonly hasPermission: () => Promise<boolean>;
  /** Saved settings from the local copy (owned by `profile`, wired here: A1). */
  readonly readSettings: () => Promise<ReminderChoice>;
  /** One line for the Profile row ("No dia, 09:00", "Desligados"). */
  readonly readSummary: () => Promise<string>;
  /** `reminders.set` through the OperationEnqueuer; call `sync` after `saved`. */
  readonly save: SetReminders;
  /** The app's notification settings in Android (Abrir configurações). */
  readonly openSettings: () => void;
  /** Route to open when a reminder is tapped; returns the unsubscribe function. */
  readonly onNotificationOpened: (listener: (url: string) => void) => () => void;
}

export interface ProgressDependencies {
  readonly registerRating: RegisterRating;
  readonly loadRatingContext: (dishId: string) => Promise<RatingContext>;
  /** Local progress snapshot read by the Celebration (#84); never touches the network. */
  readonly snapshots: ProgressSnapshotSource;
  /** Collection tab (#85): the whole read model from the offline copy, no network. */
  readonly collection: ProgressModelSource;
}

export interface ProfileDependencies {
  /**
   * Creates the anonymous account and pulls the first download set (catalog index for the
   * cuisines step). `offline` only when the account could not be created; a failed pull is not
   * fatal because the cuisines step works without a catalog.
   */
  readonly prepareAccount: () => Promise<'ready' | 'offline'>;
  readonly registerRestrictions: RegisterRestrictions;
  readonly listCuisines: () => Promise<readonly CuisineOption[]>;
  readonly saveCulinaryPreferences: SaveCulinaryPreferences;
  /** Profile tab (#78): local snapshot, removal and preference changes. */
  readonly readProfile: () => Promise<ProfileSnapshot>;
  readonly revokeRestriction: RevokeRestriction;
  /** Unlike `saveCulinaryPreferences`, sends an empty list too (unchecking the last cuisine). */
  readonly savePreferences: (cuisineIds: readonly string[]) => Promise<SavePreferencesResult>;
}

export async function createMobileDependencies(
  config: MobileConfig = readMobileConfig(),
): Promise<MobileDependencies> {
  const now = () => new Date();
  const localDatabase = await openLocalDatabase(config.databaseName);
  await runMigrations(localDatabase, LOCAL_MIGRATIONS);

  const tokenStore = createSecureStoreTokenStore();
  // The server ended the anonymous account (#168): start over through onboarding. The steps are
  // read lazily because the reminders and the suggestion round are built further down.
  const recovery = createSessionRecovery({
    markLost: () => tokenStore.markLost(),
    clearAccountCopy: () => clearAccountCopy(localDatabase),
    syncReminders: () => syncReminders(),
    resetMemory: () => {
      suggestionRound.invalidate();
      kitchenNews.clear();
    },
  });
  const startRestart = (): void => {
    recovery.restart().catch((error: unknown) => {
      // Error name only (A13); the next remote call or app start tries again.
      if (__DEV__) console.warn('Session restart failed:', (error as Error).name);
    });
  };
  const rawHttp = createFetchHttpClient({
    baseUrl: config.apiBaseUrl,
    fetch: (input, init) => fetch(input, init),
    tokenStore,
    packageVersion: PACKAGE_VERSION,
    now,
    onSessionLost: startRestart,
  });
  const sessions = createSessionGate({
    http: rawHttp,
    tokens: tokenStore,
    hasAccountCopy: () => hasAccountCopy(localDatabase),
    recover: () => recovery.restart(),
    onSessionLost: startRestart,
  });

  // Demo/local: photos are served by the API (ADR-012 item 5). The cloud target swaps this
  // resolver for the Storage static URL without touching PhotoManager.
  const photos = createFileSystemPhotoManager(
    (hash) => `${config.apiBaseUrl.replace(/\/$/, '')}/v1/photos/${hash}`,
    // The demo route requires the bearer token. Photos are fetched right after an API call that
    // already renewed it, so the stored access token is current; a 401 only skips that photo.
    async (): Promise<Record<string, string>> => {
      const tokens = await tokenStore.read();
      return tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {};
    },
  );

  const routineRepository = createRoutineRepository(localDatabase, photos);
  const notifier = createExpoReminderNotifier();
  const reminderConfig = createReminderConfigReader(localDatabase);
  const readReminderSettings = async (): Promise<ReminderChoice> => {
    const { active, frequency, time } = await reminderConfig.read();
    return { active, frequency, time };
  };
  const syncReminders = createSyncReminders({
    config: reminderConfig,
    items: routineItemsForReminders(() => routineRepository.listPlansWithItems()),
    notifier,
    now,
    // Date#getTimezoneOffset uses the opposite sign (UTC-3 → 180).
    utcOffsetMinutes: (instant) => -instant.getTimezoneOffset(),
    onFailure: (error) => {
      // Error name only, as in syncInBackground: a message could echo local data (A13).
      if (__DEV__) console.warn('Reminder sync failed:', (error as Error).name);
    },
  });

  const downloadSet = createDownloadSetSync({
    http: rawHttp,
    localDatabase,
    ensurePhotos: async (hashes) => {
      await photos.ensureDownloaded(hashes);
    },
    now,
    onUpdated: async () => {
      // A pull may update profile_local.reminders or routine_items_local; never throws (ADR-009).
      await syncReminders();
    },
    onBackgroundError: (error) => {
      // Same A13 policy as syncInBackground: error name only, ignore pre-onboarding SessionExpiredError.
      const { name } = error as Error;
      if (__DEV__ && name !== 'SessionExpiredError') console.warn('Background sync skipped:', name);
    },
  });
  const http = withDownloadSetFollowUp(rawHttp, downloadSet);

  const newUuidV7 = createUuidV7Generator({ randomBytes: getRandomBytes, now: Date.now });

  const operationEnqueuer = createDirectOnlineOperationEnqueuer({
    http: rawHttp,
    localDatabase,
    // Feature projectors are registered here as features land (MVP-04E/F, MVP-05D).
    projectors: {
      'rating.register': projectRatingRegistered,
      ...restrictionProjectors,
      ...remindersProjectors,
      ...routineProjectors,
    },
    newOperationId: newUuidV7,
    now,
    onConfirmed: ({ localCopy }) => {
      void downloadSet.scheduleFollowUp({ onlyIfInFlight: localCopy === 'updated' });
    },
  });

  const kitchenNews = createKitchenNews();
  const suggestionRound = createSuggestionRound({
    gateway: createSuggestionsGateway({ http, sessions }),
    store: createSuggestionsLocalStore(localDatabase),
    photos: {
      // Cached file first; otherwise one download attempt. Offline or missing → placeholder.
      localUri: async (hash) => {
        try {
          const cached = await photos.getLocalUri(hash);
          if (cached) return cached;
          await photos.ensureDownloaded([hash]);
          return await photos.getLocalUri(hash);
        } catch {
          return null;
        }
      },
    },
    newIdempotencyKey: newUuidV7,
  });
  const suggestions = approvalMarksKitchenNews(suggestionRound, kitchenNews);

  const preferences = createPreferencesRepository({ http, localDatabase });
  // Device-only "em preparo" state, shared by the recipe feature and the rating's completion port.
  const cookingState = createCookingStateRepository(localDatabase);
  const profileRepository = createProfileRepository(localDatabase);
  const progressRepository = createProgressRepository(localDatabase, photos);
  const routineCandidates = createRoutineCandidatesReader(localDatabase, photos);
  const routineGateway = createRoutineGateway({ http, sessions });
  // Routine writes reschedule reminders through this port, so routine never imports reminders (A1).
  const onRoutineChanged = (): void => {
    void syncReminders();
  };
  const routineItemCompletion = createRoutineItemCompletion(localDatabase);

  return {
    http,
    sessions,
    session: recovery,
    localDatabase,
    operationEnqueuer,
    downloadSet,
    photos,
    onboarding: createOnboardingRepository(localDatabase),
    profile: profileChangesInvalidate(
      {
        prepareAccount: async () => {
          try {
            await sessions.createAccount();
          } catch (error) {
            if (isUnreachable(error)) return 'offline';
            throw error;
          }
          try {
            await downloadSet.pull();
          } catch (error) {
            if (__DEV__) console.warn('First download set skipped:', (error as Error).name);
          }
          return 'ready';
        },
        registerRestrictions: createRegisterRestrictions({ enqueuer: operationEnqueuer, now }),
        listCuisines: () => preferences.listCuisines(),
        saveCulinaryPreferences: createSaveCulinaryPreferences(preferences),
        readProfile: () => profileRepository.read(),
        revokeRestriction: createRevokeRestriction({ enqueuer: operationEnqueuer }),
        savePreferences: (cuisineIds) => preferences.save(cuisineIds),
      },
      suggestionRound,
    ),
    suggestions,
    recipe: createRecipeFeature({
      recipes: createRecipeRepository({ http, localDatabase, photos }),
      cooking: cookingState,
      candidates: createCandidatesReader(localDatabase),
      now,
    }),
    routine: {
      createPlan: createCreatePlan({
        gateway: routineGateway,
        store: routineRepository,
        newId: newUuidV7,
        onRoutineChanged,
      }),
      addItem: createAddRoutineItem({
        gateway: routineGateway,
        store: routineRepository,
        newId: newUuidV7,
        onRoutineChanged,
      }),
      rescheduleItem: createRescheduleRoutineItem({
        enqueuer: operationEnqueuer,
        onRoutineChanged,
      }),
      removeItem: createRemoveRoutineItem({
        enqueuer: operationEnqueuer,
        onRoutineChanged,
      }),
      loadCurrentPlan: createLoadCurrentPlan({
        store: routineRepository,
        now,
      }),
      listPlans: () => routineRepository.listPlansWithItems(),
      listCandidates: routineCandidates,
    },
    progress: {
      registerRating: createRegisterRating({
        enqueuer: operationEnqueuer,
        progress: progressRepository,
        // UC10 FA2: "today" is the device's local day; the API never guesses the user's zone.
        plannedItemToday: {
          find: (dishId) => routineItemCompletion.findPlanned(dishId, toLocalIsoDate(now())),
        },
        completionListener: completionUpdatesKitchenAndPlan({
          cooking: cookingState,
          candidates: createCandidateRemoval(localDatabase),
          routineItems: routineItemCompletion,
          onRoutineChanged,
        }),
      }),
      loadRatingContext: (dishId) => loadRatingContext(progressRepository, dishId),
      snapshots: progressRepository,
      collection: progressRepository,
    },
    reminders: {
      sync: syncReminders,
      requestPermission: () => notifier.requestPermission(),
      hasPermission: () => notifier.hasPermission(),
      readSettings: readReminderSettings,
      readSummary: async () => formatReminderSummary(await readReminderSettings()),
      save: createSetReminders({ enqueuer: operationEnqueuer }),
      openSettings: openNotificationSettings,
      onNotificationOpened: (listener) => notifier.onOpened(listener),
    },
    kitchenNews,
    syncInBackground: async () => {
      try {
        // Never creates an account: before onboarding there is nothing to pull, and a lost
        // session starts the restart from here on the next app start (#168).
        await sessions.requireSession();
        await downloadSet.pull();
      } catch (error) {
        // Error names only: messages could echo payloads, and restrictions never go to logs (A13).
        // A plain SessionExpiredError is the first launch before onboarding: nothing to report.
        const { name } = error as Error;
        if (__DEV__ && name !== 'SessionExpiredError')
          console.warn('Background sync skipped:', name);
      }
      // The pull may bring new reminder settings or routine items; never throws.
      await syncReminders();
    },
  };
}

/**
 * Straight to this app's notification settings, where the permission is turned on; the general
 * app settings page is the fallback when the intent is not available (older Android, iOS).
 */
function openNotificationSettings(): void {
  const appPackage = Constants.expoConfig?.android?.package;
  const general = () => Linking.openSettings().catch(() => undefined);
  if (!appPackage) {
    void general();
    return;
  }
  Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
    { key: 'android.provider.extra.APP_PACKAGE', value: appPackage },
  ]).catch(general);
}

// Same retryable set as the enqueuer: no network, 5xx or rate limit (ADR-008 Stage 1).
function isUnreachable(error: unknown): boolean {
  if (error instanceof NetworkUnavailableError) return true;
  return error instanceof HttpError && (error.status >= 500 || error.status === 429);
}

async function openLocalDatabase(databaseName: string): Promise<LocalDatabase> {
  const keyHex = await createSecureStoreDatabaseKeyStore().getOrCreateKey();
  try {
    return await openSqlCipherDatabase({ databaseName, keyHex });
  } catch (error) {
    // Only a key mismatch resets the copy; a build without SQLCipher (SqlCipherUnavailableError)
    // must stop here (A05) — deleting the file would destroy data without fixing anything.
    if (!(error instanceof LocalDatabaseUnreadableError)) throw error;
    // The key no longer matches the file (e.g. secure storage was wiped). Stage 1 keeps the
    // server as source of truth, so start an empty copy and let the download set refill it;
    // only the device-only "em preparo" state is lost.
    await deleteSqlCipherDatabase(databaseName);
    return openSqlCipherDatabase({ databaseName, keyHex });
  }
}
