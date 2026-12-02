import type { LocalDatabase, SqlExecutor } from '../local-db/local-database';
import {
  API_ROUTES,
  type ApiRoute,
  type ApiSuccessBody,
  type HttpClient,
} from '../network/http-client';

type DownloadSet = ApiSuccessBody<'getDownloadSet'>;

export interface DownloadSetSyncDeps {
  readonly http: HttpClient;
  readonly localDatabase: LocalDatabase;
  /** Fetches recipe photos by hash (PhotoManager, ADR-012); injected to keep core areas apart. */
  readonly ensurePhotos: (hashes: readonly string[]) => Promise<void>;
  readonly now: () => Date;
  /** Runs after layer 1 commits (e.g. reschedule reminders from profile/routine, ADR-009). */
  readonly onUpdated?: () => void | Promise<void>;
  /** Called when a background follow-up pull fails; never surfaced as a user error (A13). */
  readonly onBackgroundError?: (error: unknown) => void;
}

export type DownloadSetOutcome =
  | { readonly status: 'unchanged' }
  | {
      readonly status: 'updated';
      readonly version: string;
      readonly recipesDownloaded: number;
      /** The app warns, but does not block, when its allergen package is older (ADR-014). */
      readonly minPackageVersion: string;
    };

export interface FollowUpOptions {
  /** When true, does nothing unless a pull is already in flight. */
  readonly onlyIfInFlight?: boolean;
}

export interface DownloadSetSync {
  /** @throws NetworkUnavailableError / HttpError; local data stays consistent either way. */
  pull(): Promise<DownloadSetOutcome>;
  /**
   * Schedules a best-effort follow-up pull to reconcile a confirmed mutation (ADR-008).
   * Multiple calls during the same pull coalesce into one extra pull; failures go to
   * `onBackgroundError` and never reject.
   */
  scheduleFollowUp(options?: FollowUpOptions): Promise<void>;
  /** Resolves once any in-flight pull and pending follow-up have settled; never rejects. */
  whenIdle(): Promise<void>;
}

const VERSION_KEY = 'downloadSetVersion';
const LAST_SYNC_KEY = 'lastSyncAt';

/**
 * Pulls the download set (`GET /v1/sync/download-set`) into the encrypted local copy (ADR-008).
 *
 * The set version is stored only after recipes and photos are on disk: storing it first would
 * make the next pull answer 304 and silently drop recipes that failed to download.
 */
export function createDownloadSetSync(deps: DownloadSetSyncDeps): DownloadSetSync {
  let inFlight: Promise<DownloadSetOutcome> | null = null;
  let followUpPending = false;
  let followUpRun: Promise<void> | null = null;

  async function setMeta(tx: SqlExecutor, key: string, value: string) {
    await tx.execute(
      'INSERT INTO meta_sync (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      [key, value],
    );
  }

  async function runSinglePull(): Promise<DownloadSetOutcome> {
    const [stored] = await deps.localDatabase.query<{ value: string }>(
      'SELECT value FROM meta_sync WHERE key = ?',
      [VERSION_KEY],
    );
    const response = await deps.http.call('getDownloadSet', {
      query: stored ? { version: stored.value } : {},
    });
    const syncedAt = deps.now().toISOString();

    const set = response.data;
    if (!set) {
      await deps.localDatabase.transaction((tx) => setMeta(tx, LAST_SYNC_KEY, syncedAt));
      return { status: 'unchanged' };
    }

    // A mutation confirmed while this request was in flight: skip writing the superseded snapshot
    // so the UI never flashes old data and an offline follow-up cannot revert the local projection.
    if (followUpPending) {
      return { status: 'unchanged' };
    }

    await deps.localDatabase.transaction((tx) => writeLayerOne(tx, set));
    await deps.onUpdated?.();

    const recipesDownloaded = await downloadRecipes(set, syncedAt);

    await deps.localDatabase.transaction(async (tx) => {
      await setMeta(tx, VERSION_KEY, set.version);
      await setMeta(tx, LAST_SYNC_KEY, syncedAt);
    });

    return {
      status: 'updated',
      version: set.version,
      recipesDownloaded,
      minPackageVersion: set.minPackageVersion,
    };
  }

  function startPull(): Promise<DownloadSetOutcome> {
    if (inFlight) return inFlight;

    const run = runSinglePull().finally(() => {
      if (inFlight === run) inFlight = null;
      if (followUpPending) {
        void triggerBackgroundDrain();
      }
    });
    inFlight = run;
    return run;
  }

  function triggerBackgroundDrain(): Promise<void> {
    if (followUpRun) return followUpRun;

    const drain = (async () => {
      while (true) {
        if (inFlight) {
          await inFlight.catch(() => undefined);
        }
        if (!followUpPending) break;
        // Clear before starting so a mutation confirmed during this follow-up chains another pull.
        followUpPending = false;
        try {
          await startPull();
        } catch (error) {
          deps.onBackgroundError?.(error);
        }
      }
    })().finally(() => {
      if (followUpRun === drain) followUpRun = null;
      if (followUpPending) {
        void triggerBackgroundDrain();
      }
    });

    followUpRun = drain;
    return drain;
  }

  return {
    pull() {
      return startPull();
    },

    scheduleFollowUp(options?: FollowUpOptions) {
      if (options?.onlyIfInFlight && !inFlight) {
        return Promise.resolve();
      }
      followUpPending = true;
      return triggerBackgroundDrain();
    },

    async whenIdle() {
      while (inFlight || followUpRun || followUpPending) {
        if (followUpRun) {
          await followUpRun;
        } else if (inFlight) {
          await inFlight.catch(() => undefined);
        } else if (followUpPending) {
          await triggerBackgroundDrain();
        }
      }
    },
  };

  async function downloadRecipes(set: DownloadSet, downloadedAt: string): Promise<number> {
    const current = new Map(
      (
        await deps.localDatabase.query<{ dish_id: string; updated_at: string }>(
          'SELECT dish_id, updated_at FROM recipes_local',
        )
      ).map((row) => [row.dish_id, row.updated_at]),
    );
    const pending = set.recipesToDownload.filter(
      (item) => current.get(item.dishId) !== item.updatedAt,
    );

    for (const item of pending) {
      const { data } = await deps.http.call('getRecipe', { path: { dishId: item.dishId } });
      await deps.localDatabase.execute(
        `INSERT INTO recipes_local (dish_id, updated_at, photo_hash, data, downloaded_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (dish_id) DO UPDATE SET updated_at = excluded.updated_at,
           photo_hash = excluded.photo_hash, data = excluded.data, downloaded_at = excluded.downloaded_at`,
        [item.dishId, item.updatedAt, item.photoHash ?? null, JSON.stringify(data), downloadedAt],
      );
    }

    const hashes = pending.flatMap((item) => (item.photoHash ? [item.photoHash] : []));
    if (hashes.length > 0) {
      await deps.ensurePhotos(hashes);
    }
    return pending.length;
  }
}

async function writeLayerOne(tx: SqlExecutor, set: DownloadSet): Promise<void> {
  // Single row (CHECK id = 1) replaced inside this same transaction, so a failure further down
  // never leaves a fresh catalog next to stale ratings and unlocks.
  await tx.execute(
    `INSERT INTO catalog_index_local (id, data, generated_at) VALUES (1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET data = excluded.data, generated_at = excluded.generated_at`,
    [JSON.stringify(set.catalogIndex), set.generatedAt],
  );

  // onboarded_at is device-only state, so the upsert must not overwrite it.
  await tx.execute(
    `INSERT INTO profile_local (id, name, culinary_preferences, reminders, updated_at)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name,
       culinary_preferences = excluded.culinary_preferences,
       reminders = excluded.reminders, updated_at = excluded.updated_at`,
    [
      set.profile.name ?? null,
      JSON.stringify(set.profile.culinaryPreferences),
      set.profile.reminders ? JSON.stringify(set.profile.reminders) : null,
      set.generatedAt,
    ],
  );

  // Full replacement: a restriction revoked on the server must disappear here too (RN09).
  await tx.execute('DELETE FROM restrictions_local');
  for (const restriction of set.restrictions) {
    await tx.execute(
      'INSERT INTO restrictions_local (restriction_type, consent_at) VALUES (?, ?)',
      [restriction.restrictionType, restriction.consentAt],
    );
  }

  await tx.execute('DELETE FROM candidates_local');
  for (const candidate of set.candidates) {
    await tx.execute(
      'INSERT INTO candidates_local (suggestion_id, dish_id, data) VALUES (?, ?, ?)',
      [candidate.id, candidate.dish.dishId, JSON.stringify(candidate)],
    );
  }

  // Full replacement: plans that aged out or items removed on the server must disappear locally.
  await tx.execute('DELETE FROM routine_items_local');
  await tx.execute('DELETE FROM plans_local');
  for (const plan of set.plans) {
    await tx.execute(
      `INSERT INTO plans_local (id, period, start_date, end_date, shopping_list)
       VALUES (?, ?, ?, ?, ?)`,
      [
        plan.id,
        plan.period,
        plan.startDate,
        computePlanEndDate(plan.startDate, plan.period),
        plan.shoppingList ? JSON.stringify(plan.shoppingList) : null,
      ],
    );
    for (const item of plan.items) {
      await tx.execute(
        `INSERT INTO routine_items_local (id, plan_id, dish_id, prep_date, status)
         VALUES (?, ?, ?, ?, ?)`,
        [item.id, plan.id, item.dishId, item.prepDate, item.status],
      );
    }
  }

  await tx.execute('DELETE FROM ratings_local');
  for (const rating of set.ratings) {
    await tx.execute(
      'INSERT INTO ratings_local (id, dish_id, data, rated_on) VALUES (?, ?, ?, ?)',
      [rating.id, rating.dishId, JSON.stringify(rating), rating.date],
    );
  }

  // Unlocks only accumulate (RN04): never delete, ignore ones we already have.
  for (const evolution of set.evolutionUnlocks) {
    await tx.execute(
      "INSERT OR IGNORE INTO unlocks_local (kind, target_id, unlocked_at) VALUES ('evolution', ?, NULL)",
      [evolution],
    );
  }
  for (const award of set.badgeAwards) {
    await tx.execute(
      "INSERT OR IGNORE INTO unlocks_local (kind, target_id, unlocked_at) VALUES ('badge', ?, ?)",
      [award.definitionId, award.unlockedAt],
    );
  }
}

/**
 * Wraps an HttpClient so direct online mutations outside OperationEnqueuer (routes marked
 * `mutatesDownloadSet: true` in `API_ROUTES`) chain a follow-up pull if one is in flight.
 */
export function withDownloadSetFollowUp(
  http: HttpClient,
  downloadSet: Pick<DownloadSetSync, 'scheduleFollowUp'>,
): HttpClient {
  return {
    async call(operationId, options) {
      const response = await http.call(operationId, options);
      const route: ApiRoute = API_ROUTES[operationId];
      if (route.mutatesDownloadSet) {
        void downloadSet.scheduleFollowUp({ onlyIfInFlight: true });
      }
      return response;
    },
  };
}

// UC05: week spans 7 inclusive days (startDate..startDate+6); fortnight spans 14 (startDate..startDate+13).
function computePlanEndDate(startDate: string, period: 'week' | 'fortnight'): string {
  const [yearStr, monthStr, dayStr] = startDate.split('-');
  const shifted = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + (period === 'week' ? 6 : 13)),
  );
  const year = String(shifted.getUTCFullYear()).padStart(4, '0');
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
