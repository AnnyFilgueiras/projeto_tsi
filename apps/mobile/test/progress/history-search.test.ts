import { filterHistory } from '../../src/features/progress/domain/history-search';

const entry = (ratingId: string, dishName: string | null) => ({ ratingId, dishName });

describe('history search (UX-02F, Histórico)', () => {
  const history = [
    entry('h1', 'Onigiri de Salmão Grelhado'),
    entry('h2', 'Homus de Grão-de-Bico'),
    entry('h3', 'Homus de Grão-de-Bico'),
    entry('h4', null),
  ];

  it('ignores accents, case and outer spaces in the query', () => {
    expect(filterHistory(history, '  GRÃO ').map((item) => item.ratingId)).toEqual(['h2', 'h3']);
  });

  it('matches the dish name without accents and keeps every preparation of that dish', () => {
    expect(filterHistory(history, 'grao').map((item) => item.ratingId)).toEqual(['h2', 'h3']);
  });

  it('a blank query keeps the whole history in order', () => {
    expect(filterHistory(history, '   ')).toBe(history);
  });

  it('a dish that left the catalog never matches a query', () => {
    expect(filterHistory(history, 'a').map((item) => item.ratingId)).toEqual(['h1', 'h2', 'h3']);
  });
});
