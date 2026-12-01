export interface CuisineOption {
  readonly id: string;
  readonly name: string;
  /** Continent codes of the download set (`europe`, `asia`…); shown as the cuisine's region. */
  readonly continents: readonly string[];
}

export type SavePreferencesResult = 'saved' | 'unavailable';

/** Implemented by `data/preferences-repository` and injected at the composition root (A8). */
export interface CulinaryPreferencesStore {
  /** Cuisines of the local catalog index; empty before the first download set. */
  listCuisines(): Promise<readonly CuisineOption[]>;
  /** `unavailable` = nothing changed anywhere (offline, 5xx or 429). */
  save(cuisineIds: readonly string[]): Promise<SavePreferencesResult>;
}

export type SaveCulinaryPreferences = (
  cuisineIds: readonly string[],
) => Promise<SavePreferencesResult>;

/**
 * Culinary preferences are optional (RN10): an empty choice is the same as skipping, so it sends
 * nothing instead of overwriting the profile with an empty list.
 */
export function createSaveCulinaryPreferences(
  store: CulinaryPreferencesStore,
): SaveCulinaryPreferences {
  return async (cuisineIds) => (cuisineIds.length === 0 ? 'saved' : store.save(cuisineIds));
}

/**
 * Whether two cuisine choices differ, whatever their order: the Profile's batch editor shows
 * "Salvar" and asks "Descartar alterações?" only when this is true. The Profile sends its list
 * through `CulinaryPreferencesStore.save` directly, not through the function above, because an
 * empty list there must reach the server (RN10: unchecking the last cuisine is a real change).
 */
export function preferencesDiffer(before: readonly string[], after: readonly string[]): boolean {
  const saved = new Set(before);
  const chosen = new Set(after);
  if (saved.size !== chosen.size) return true;
  for (const id of chosen) if (!saved.has(id)) return true;
  return false;
}
