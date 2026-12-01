import {
  buildProgressModel,
  type ProgressSnapshot,
  type StoredRating,
} from '../../src/features/progress/domain/progress-model';
import { CATALOG, CUISINE, DISH } from './fixtures';

function snapshotWith(ratings: StoredRating[]): ProgressSnapshot {
  return { catalog: CATALOG, ratings, unlocks: [], lastSyncAt: null };
}

function dish(dishId: string, name: string | null, stars: number | null) {
  return { dishId, name, completed: stars !== null, stars, level: 1, photoUri: null };
}

const PHOTO = (dishId: string) => `file:///photos/${dishId}.webp`;

describe('buildProgressModel for the Collection tab (US12, US14)', () => {
  it('US14: lists the cuisine dishes, completed first with the stars of the latest preparation', () => {
    const model = buildProgressModel(
      snapshotWith([
        { id: 'r1', dishId: DISH.moqueca, score: 6, date: '2026-11-10T12:00:00.000Z' },
        { id: 'r2', dishId: DISH.moqueca, score: 9, date: '2026-11-14T12:00:00.000Z' },
        { id: 'r3', dishId: DISH.feijoadaLight, score: 8, date: '2026-11-12T12:00:00.000Z' },
      ]),
    );

    const brasileira = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.brasileira);

    expect(brasileira?.dishes).toEqual([
      { ...dish(DISH.feijoadaLight, 'Feijoada leve', 4), level: 2 },
      dish(DISH.moqueca, 'Moqueca', 4.5),
      dish(DISH.feijoada, 'Feijoada', null),
      { ...dish(DISH.feijoadaVegana, 'Feijoada vegana', null), level: 3 },
    ]);
  });

  it('US14: a cuisine without ratings lists every dish as pending', () => {
    const model = buildProgressModel(snapshotWith([]));

    const japonesa = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.japonesa);

    expect(japonesa?.dishes.map((dish) => [dish.name, dish.completed])).toEqual([
      ['Lámen', false],
      ['Sushi', false],
    ]);
  });

  it('#86 format C: an evolution whose base dish was not cooked is a nameless mystery tile', () => {
    const model = buildProgressModel(snapshotWith([]));

    const brasileira = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.brasileira);

    // Mysteries go last; the RN07 counts still include them, so nothing shrinks on reveal.
    expect(brasileira?.dishes).toEqual([
      dish(DISH.feijoada, 'Feijoada', null),
      dish(DISH.moqueca, 'Moqueca', null),
      { ...dish(DISH.feijoadaLight, null, null), level: 2 },
      { ...dish(DISH.feijoadaVegana, null, null), level: 3 },
    ]);
    expect(brasileira).toMatchObject({ totalDishes: 4, missingDishes: 4 });
  });

  it('#86 format C: every level shows; a mystery names its base only when the base is revealed', () => {
    const [chain] = buildProgressModel(snapshotWith([])).evolutionChains;

    expect(
      chain?.nodes.map((node) => [node.dishId, node.name, node.status, node.baseDish]),
    ).toEqual([
      [DISH.feijoada, 'Feijoada', 'unlocked', null],
      [DISH.feijoadaLight, null, 'locked', { dishId: DISH.feijoada, name: 'Feijoada' }],
      [DISH.feijoadaVegana, null, 'locked', { dishId: DISH.feijoadaLight, name: null }],
    ]);
  });

  it('#86 format C: cooking the base reveals the next level even before its unlock syncs', () => {
    const model = buildProgressModel(
      snapshotWith([
        { id: 'r1', dishId: DISH.feijoada, score: 8, date: '2026-11-10T12:00:00.000Z' },
      ]),
    );

    const [chain] = model.evolutionChains;
    expect(chain?.nodes.map((node) => [node.name, node.status])).toEqual([
      ['Feijoada', 'completed'],
      ['Feijoada leve', 'unlocked'],
      [null, 'locked'],
    ]);
    const brasileira = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.brasileira);
    expect(brasileira?.dishes.map((dish) => dish.name)).toEqual([
      'Feijoada',
      'Feijoada leve',
      'Moqueca',
      null,
    ]);
  });

  it('US12: keeps the full comment and changes for the history sheet, trimmed', () => {
    const comment = `${'Muito saborosa, '.repeat(10)}fim.`;
    const model = buildProgressModel(
      snapshotWith([
        {
          id: 'r1',
          dishId: DISH.sushi,
          score: 7,
          date: '2026-11-10',
          comment: `  ${comment} `,
          changes: 'Sem pepino',
        },
        { id: 'r2', dishId: DISH.lamen, score: 8, date: '2026-11-11', changes: '   ' },
      ]),
    );

    expect(model.history.map((entry) => [entry.ratingId, entry.comment, entry.changes])).toEqual([
      ['r2', null, null],
      ['r1', comment, 'Sem pepino'],
    ]);
  });

  it('GAM-03: carries optional iconKey to earned and next badges and omits it when absent', () => {
    const [first, second, third] = CATALOG.badgeDefinitions;
    const model = buildProgressModel({
      catalog: {
        ...CATALOG,
        badgeDefinitions: [
          { ...first!, iconKey: 'first-dish' },
          { ...second!, iconKey: 'two-cuisines' },
          third!,
        ],
      },
      ratings: [],
      unlocks: [{ kind: 'badge', targetId: first!.id, unlockedAt: '2026-11-20T12:00:00.000Z' }],
      lastSyncAt: null,
    });

    expect(model.badges.earned).toHaveLength(1);
    expect(model.badges.earned[0]?.iconKey).toBe('first-dish');

    const nextWithKey = model.badges.next.find((b) => b.badgeId === second!.id);
    const nextWithoutKey = model.badges.next.find((b) => b.badgeId === third!.id);
    expect(nextWithKey?.iconKey).toBe('two-cuisines');
    expect(nextWithoutKey).toBeDefined();
    expect('iconKey' in nextWithoutKey!).toBe(false);
  });

  it('UX-02F: each evolution chain carries the cuisine of its base dish (flag of the card)', () => {
    const chains = buildProgressModel(snapshotWith([])).evolutionChains;

    expect(chains.map((chain) => [chain.rootDishId, chain.cuisineId])).toEqual([
      [DISH.feijoada, CUISINE.brasileira],
    ]);
  });

  it('UX-02F: a cuisine lists its evolution chains in catalog order, level by level', () => {
    const model = buildProgressModel(snapshotWith([]));

    const brasileira = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.brasileira);
    const japonesa = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.japonesa);

    expect(brasileira?.chains).toEqual([
      {
        rootDishId: DISH.feijoada,
        dishIds: [DISH.feijoada, DISH.feijoadaLight, DISH.feijoadaVegana],
      },
    ]);
    expect(japonesa?.chains).toEqual([]);
  });

  it('UX-02F: a chain strip only lists dishes of its own cuisine', () => {
    const model = buildProgressModel({
      ...snapshotWith([]),
      catalog: {
        ...CATALOG,
        dishes: [
          ...CATALOG.dishes,
          {
            id: 'd-fusion',
            name: 'Feijoada com missô',
            cuisineId: CUISINE.japonesa,
            baseDishId: DISH.feijoada,
          },
        ],
      },
    });

    const brasileira = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.brasileira);
    const japonesa = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.japonesa);

    expect(brasileira?.chains[0]?.dishIds).not.toContain('d-fusion');
    expect(japonesa?.chains).toEqual([]);
    expect(japonesa?.dishes.find((entry) => entry.dishId === 'd-fusion')?.level).toBe(2);
  });

  it('ADR-012: dishes and history entries carry the local photo, never for a mystery', () => {
    const photos = new Map(
      [DISH.feijoada, DISH.feijoadaLight, DISH.feijoadaVegana, DISH.sushi].map((id) => [
        id,
        PHOTO(id),
      ]),
    );

    const model = buildProgressModel(
      snapshotWith([{ id: 'r1', dishId: DISH.sushi, score: 8, date: '2026-11-10' }]),
      photos,
    );

    const brasileira = model.cuisines.find((cuisine) => cuisine.cuisineId === CUISINE.brasileira);
    expect(brasileira?.dishes.map((entry) => [entry.dishId, entry.photoUri])).toEqual([
      [DISH.feijoada, PHOTO(DISH.feijoada)],
      [DISH.moqueca, null],
      // #86: a photo would reveal the mystery as much as its name would.
      [DISH.feijoadaLight, null],
      [DISH.feijoadaVegana, null],
    ]);
    expect(model.history.map((entry) => entry.photoUri)).toEqual([PHOTO(DISH.sushi)]);
  });
});
