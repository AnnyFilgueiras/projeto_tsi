/**
 * Folds a string for tolerant search: accents and case are ignored both ways, so "japao" finds
 * Japão and "peca" finds Pecã.
 */
export function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
