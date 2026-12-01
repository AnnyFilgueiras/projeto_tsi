import { foldForSearch } from '../../../shared/format';

/**
 * History search of the Collection tab (UX-02F): matches only the dish name, ignoring accents
 * and case, so "grao" finds "Homus de Grão-de-Bico" on a keyboard without dead keys. Every
 * preparation of a matching dish stays, in the original (newest first) order.
 */
export function filterHistory<T extends { readonly dishName: string | null }>(
  history: readonly T[],
  query: string,
): readonly T[] {
  const term = foldForSearch(query.trim());
  if (!term) return history;
  return history.filter(
    (entry) => entry.dishName !== null && foldForSearch(entry.dishName).includes(term),
  );
}
