import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { type FC, useState } from 'react';
import { AccessibilityInfo, Image, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';
import {
  buildProgressModel,
  type ProgressModel,
  type ProgressSnapshot,
  type StoredRating,
  type StoredUnlock,
} from '../../src/features/progress/domain/progress-model';
import { CollectionScreen } from '../../src/features/progress/ui/collection/CollectionScreen';
import type { CollectionView } from '../../src/features/progress/ui/collection/collection-view';
import { BADGE_ICONS } from '../../src/shared/ui';
import { BADGE, CATALOG, CUISINE, DISH } from './fixtures';

const RATINGS: StoredRating[] = [
  {
    id: 'r1',
    dishId: DISH.feijoada,
    score: 9,
    date: '2026-11-18T15:00:00.000Z',
    comment: 'Ficou ótima com farofa.',
  },
  {
    id: 'r2',
    dishId: DISH.feijoada,
    score: 7,
    date: '2026-11-22T15:00:00.000Z',
    comment: 'Segunda vez, mais rápida.',
    changes: 'Usei bacon defumado.',
  },
];

const UNLOCKS: StoredUnlock[] = [
  { kind: 'evolution', targetId: DISH.feijoadaLight, unlockedAt: null },
  { kind: 'badge', targetId: BADGE.firstDish, unlockedAt: '2026-11-18T15:00:00.000Z' },
];

// GAM-04: one next milestone carries seed artwork, so the locked art can be checked.
const COLLECTION_CATALOG = {
  ...CATALOG,
  badgeDefinitions: CATALOG.badgeDefinitions.map((badge) =>
    badge.id === BADGE.twoCuisines ? { ...badge, iconKey: 'stamped-passport' } : badge,
  ),
};

function snapshot(ratings = RATINGS, unlocks = UNLOCKS): ProgressSnapshot {
  return {
    catalog: COLLECTION_CATALOG,
    ratings,
    unlocks,
    lastSyncAt: '2026-11-23T10:00:00.000Z',
  };
}

function setup({
  initialView = 'cuisines' as CollectionView,
  load = async (): Promise<ProgressModel> => buildProgressModel(snapshot()),
} = {}) {
  const progress = { loadProgress: jest.fn(load) };
  const callbacks = {
    onOpenRecipe: jest.fn(),
    onGoToDiscover: jest.fn(),
    onGoToKitchen: jest.fn(),
  };
  let refresh: () => void = () => undefined;
  // Stands in for the route: `view` lives in the URL there.
  function Harness() {
    const [view, setView] = useState<CollectionView>(initialView);
    const [refreshKey, setRefreshKey] = useState(0);
    refresh = () => setRefreshKey((key) => key + 1);
    return (
      <CollectionScreen
        progress={progress}
        refreshKey={refreshKey}
        view={view}
        onChangeView={setView}
        {...callbacks}
      />
    );
  }
  render(<Harness />);
  return { progress, refresh: () => act(() => refresh()), ...callbacks };
}

describe('CollectionScreen (§10, #85)', () => {
  // The bar animation runs on real timers outside act(); its behavior is ProgressBar's own test.
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  });
  afterEach(() => jest.restoreAllMocks());

  it('shows the skeleton while the local copy is read', async () => {
    let resolve: (model: ProgressModel) => void = () => undefined;
    setup({ load: () => new Promise((done) => (resolve = done)) });

    const skeleton = screen.getByTestId('collection-skeleton');
    expect(skeleton.props.accessibilityLabel).toBe('Carregando a coleção');
    expect(skeleton.props.accessibilityState).toEqual({ busy: true });
    await act(async () => resolve(buildProgressModel(snapshot())));
    expect(screen.queryByTestId('collection-skeleton')).toBeNull();
  });

  it('focuses the title, read as a header, when the tab opens', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    setup();

    await screen.findByText('Faltam 3');
    await waitFor(() => expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus'));
    expect(screen.getByRole('header', { name: 'Coleção' })).toBeTruthy();
  });

  it('UX-02F: lean summary with dishes and cuisines only, no continents', async () => {
    setup();

    expect(await screen.findByLabelText('1 prato, 1 culinária')).toBeTruthy();
    expect(screen.queryByText(/continentes/)).toBeNull();
  });

  it('US14: cuisine cards with what is missing, expandable, with the trail and the other dishes', async () => {
    setup();

    expect(await screen.findByText('Faltam 3')).toBeTruthy();
    expect(screen.getByText('Faltam 2')).toBeTruthy();
    const brasileira = screen.getByRole('button', { name: 'Brasileira, 1 de 4 pratos' });
    expect(brasileira.props.accessibilityState).toMatchObject({ expanded: false });
    expect(screen.queryByTestId(`dish-tile-${DISH.feijoada}`)).toBeNull();

    fireEvent.press(brasileira);

    expect(
      screen.getByRole('button', { name: 'Brasileira, 1 de 4 pratos' }).props.accessibilityState,
    ).toMatchObject({ expanded: true });
    // One chain: "TRILHA DE EVOLUÇÃO", levels left to right, the mystery without its name (#86).
    expect(screen.getByText('TRILHA DE EVOLUÇÃO')).toBeTruthy();
    expect(
      screen.getByLabelText(
        'Trilha de evolução: Feijoada, depois Feijoada leve, depois Prato misterioso',
      ),
    ).toBeTruthy();
    // Latest preparation wins (RN06): 7/2 = 3,5.
    expect(screen.getByLabelText('NÍVEL 1, Feijoada, concluído, nota 3,5 de 5')).toBeTruthy();
    expect(screen.getByLabelText('NÍVEL 2, Feijoada leve, ainda não preparado')).toBeTruthy();
    expect(screen.getByLabelText('NÍVEL 3, Prato misterioso, ainda não revelado')).toBeTruthy();
    expect(screen.getByText('OUTROS PRATOS')).toBeTruthy();
    expect(screen.getByLabelText('Moqueca, ainda não preparado')).toBeTruthy();
    expect(
      within(screen.getByTestId(`cuisine-${CUISINE.japonesa}`)).queryByText('Sushi'),
    ).toBeNull();
  });

  it('UX-02F: a trail collapses to its level dots and "1 de 3"', async () => {
    setup();
    fireEvent.press(await screen.findByRole('button', { name: 'Brasileira, 1 de 4 pratos' }));

    const label = screen.getByRole('button', {
      name: 'TRILHA DE EVOLUÇÃO: 1 de 3 níveis concluídos',
    });
    expect(label.props.accessibilityState).toMatchObject({ expanded: true });
    fireEvent.press(label);

    expect(screen.queryByTestId(`dish-tile-${DISH.feijoadaLight}`)).toBeNull();
    expect(screen.getByText('1 de 3', { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'TRILHA DE EVOLUÇÃO: 1 de 3 níveis concluídos' }).props
        .accessibilityState,
    ).toMatchObject({ expanded: false });
  });

  it('UX-02F: two chains in one cuisine are numbered and named by their base dish', async () => {
    const moquecaEvo = 'd0000000-0000-4000-8000-0000000000aa';
    setup({
      load: async () =>
        buildProgressModel({
          ...snapshot(),
          catalog: {
            ...CATALOG,
            dishes: [
              ...CATALOG.dishes,
              {
                id: moquecaEvo,
                name: 'Moqueca de banana',
                cuisineId: CUISINE.brasileira,
                baseDishId: DISH.moqueca,
              },
            ],
          },
        }),
    });
    fireEvent.press(await screen.findByRole('button', { name: /^Brasileira, / }));

    expect(
      screen.getByRole('button', { name: 'TRILHA 1, Feijoada: 1 de 3 níveis concluídos' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'TRILHA 2, Moqueca: 0 de 2 níveis concluídos' }),
    ).toBeTruthy();
    // Every dish sits in a trail: no "OUTROS PRATOS" left.
    expect(screen.queryByText('OUTROS PRATOS')).toBeNull();
  });

  it('ADR-012: a dish with a local photo shows it; without one, the placeholder', async () => {
    setup({
      load: async () =>
        buildProgressModel(snapshot(), new Map([[DISH.feijoada, 'file:///photos/feijoada.webp']])),
    });
    fireEvent.press(await screen.findByRole('button', { name: 'Brasileira, 1 de 4 pratos' }));

    const feijoada = screen.getByTestId(`dish-tile-${DISH.feijoada}`);
    expect(feijoada.findByType(Image).props.source).toEqual({
      uri: 'file:///photos/feijoada.webp',
    });
    const moqueca = screen.getByTestId(`dish-tile-${DISH.moqueca}`);
    expect(within(moqueca).getByTestId('dish-thumb-placeholder')).toBeTruthy();
  });

  it('US15 / #86: evolution card with flag title; a mystery opens its base, a ready level its recipe', async () => {
    const { onOpenRecipe } = setup({ initialView: 'evolutions' });

    const title = await screen.findByRole('button', {
      name: 'Trilha Feijoada, 1 de 3 níveis concluídos',
    });
    expect(title.props.accessibilityState).toMatchObject({ expanded: true });
    expect(screen.getByText('Concluído')).toBeTruthy();
    expect(screen.getByText('Pronto para cozinhar')).toBeTruthy();
    expect(screen.queryByText('Feijoada vegana')).toBeNull();
    expect(screen.getByText('Prato misterioso')).toBeTruthy();
    // The hint is only spoken: the trail already shows the level above reveals it.
    expect(screen.queryByText(/Conclua/)).toBeNull();
    const locked = screen.getByRole('button', {
      name: 'Nível 3, prato misterioso, ainda não revelado. Conclua Feijoada leve para revelar',
    });

    fireEvent.press(locked);
    expect(onOpenRecipe).toHaveBeenLastCalledWith(DISH.feijoadaLight);
    fireEvent.press(
      screen.getByRole('button', { name: 'Nível 2, Feijoada leve, pronto para cozinhar' }),
    );
    expect(onOpenRecipe).toHaveBeenLastCalledWith(DISH.feijoadaLight);
    expect(screen.getByTestId('ready-pulse', { includeHiddenElements: true })).toBeTruthy();

    fireEvent.press(title);
    expect(screen.queryByText('Prato misterioso')).toBeNull();
    expect(screen.getByText('1 de 3', { includeHiddenElements: true })).toBeTruthy();
  });

  // Only a dish outside the chain was cooked: the empty state stays away, the chain is untouched.
  const MOQUECA_ONLY: StoredRating[] = [
    { id: 'r9', dishId: DISH.moqueca, score: 8, date: '2026-11-18T15:00:00.000Z' },
  ];

  it('#86: a mystery under another mystery shows every level but no name and no action', async () => {
    setup({
      initialView: 'evolutions',
      load: async () => buildProgressModel(snapshot(MOQUECA_ONLY, [])),
    });

    expect(await screen.findByLabelText('Nível 1, Feijoada, ainda não preparado')).toBeTruthy();
    expect(screen.getAllByText('Prato misterioso')).toHaveLength(2);
    expect(
      screen.getByLabelText(
        'Nível 3, prato misterioso, ainda não revelado. Revele o prato acima primeiro',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Feijoada leve|Feijoada vegana/)).toBeNull();
    expect(screen.getAllByRole('button', { name: /prato misterioso/ })).toHaveLength(1);
  });

  it('#86: the cuisine grid hides a mystery dish but keeps it in the count', async () => {
    setup({ load: async () => buildProgressModel(snapshot(MOQUECA_ONLY, [])) });

    fireEvent.press(await screen.findByRole('button', { name: 'Brasileira, 1 de 4 pratos' }));

    expect(screen.getAllByLabelText(/Prato misterioso, ainda não revelado/)).toHaveLength(2);
    expect(screen.queryByText('Feijoada leve')).toBeNull();
    expect(screen.getByLabelText('NÍVEL 1, Feijoada, ainda não preparado')).toBeTruthy();
  });

  it('US15: after the base dish is rated, the node shows unlocked when the tab regains focus', async () => {
    let ratings = RATINGS;
    let unlocks = UNLOCKS;
    const { refresh } = setup({
      initialView: 'evolutions',
      load: async () => buildProgressModel(snapshot(ratings, unlocks)),
    });
    expect(await screen.findByText('Prato misterioso')).toBeTruthy();

    ratings = [
      ...RATINGS,
      { id: 'r3', dishId: DISH.feijoadaLight, score: 8, date: '2026-11-24T12:00:00.000Z' },
    ];
    unlocks = [
      ...UNLOCKS,
      { kind: 'evolution', targetId: DISH.feijoadaVegana, unlockedAt: '2026-11-24T12:00:00.000Z' },
    ];
    refresh();

    expect(
      await screen.findByRole('button', {
        name: 'Nível 3, Feijoada vegana, pronto para cozinhar',
      }),
    ).toBeTruthy();
    expect(screen.queryByText('Prato misterioso')).toBeNull();
  });

  it('US16: earned medals open their details; next milestones are one item with the criterion and the locked art', async () => {
    setup({ initialView: 'badges' });

    expect(await screen.findByText('CONQUISTADOS')).toBeTruthy();
    const medal = screen.getByRole('button', {
      name: 'Primeiro prato, conquistado em 18/11/2026',
    });
    // This fixture badge declares no iconKey: the Panelada pot on the medal.
    expect(
      within(medal).getByTestId('medal-placeholder', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByText('PRÓXIMOS MARCOS')).toBeTruthy();
    expect(
      screen.getByLabelText('Dupla cozinha, 1 de 2. Conclua pratos de 2 culinárias.'),
    ).toBeTruthy();
    expect(screen.getByText('1 de 2')).toBeTruthy();
    // GAM-04: the next milestone shows its own art, dimmed and locked.
    const goal = screen.getByTestId(`next-${BADGE.twoCuisines}`);
    expect(
      within(goal).getByTestId('badge-icon-stamped-passport', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(within(goal).getByTestId('badge-lock', { includeHiddenElements: true })).toBeTruthy();

    fireEvent.press(medal);
    const sheet = within(screen.getByTestId('medal-sheet'));
    expect(sheet.getByText('CONQUISTADO EM 18/11/2026')).toBeTruthy();
    expect(sheet.getByText('Conclua um prato.')).toBeTruthy();
  });

  it('UX-02F: the medal shine never plays with reduce motion, and plays once otherwise', async () => {
    setup({ initialView: 'badges' });
    await screen.findByText('CONQUISTADOS');
    expect(screen.queryByTestId('medal-shine', { includeHiddenElements: true })).toBeNull();
    screen.unmount();

    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    setup({ initialView: 'badges' });
    await screen.findByText('CONQUISTADOS');
    expect(await screen.findByTestId('medal-shine', { includeHiddenElements: true })).toBeTruthy();
  });

  it('US12 / RN06: history cards with the note number; the sheet has the full record', async () => {
    const { onOpenRecipe } = setup({ initialView: 'history' });

    const latest = await screen.findByRole('button', {
      name: 'Feijoada, nota 3,5 de 5, 22/11/2026, toque pessoal',
    });
    expect(
      screen.getByRole('button', { name: 'Feijoada, nota 4,5 de 5, 18/11/2026' }),
    ).toBeTruthy();
    expect(within(latest).getByText('3,5')).toBeTruthy();
    expect(screen.getAllByText('Toque pessoal')).toHaveLength(1);

    fireEvent.press(latest);
    const sheet = within(screen.getByTestId('history-sheet'));
    expect(sheet.getByLabelText('Nota 3,5 de 5')).toBeTruthy();
    expect(sheet.getByText('Relato')).toBeTruthy();
    expect(sheet.getByText('Segunda vez, mais rápida.')).toBeTruthy();
    expect(sheet.getByText('Alterações')).toBeTruthy();
    expect(sheet.getByText('Usei bacon defumado.')).toBeTruthy();

    fireEvent.press(sheet.getByRole('button', { name: 'Ver receita' }));
    expect(onOpenRecipe).toHaveBeenCalledWith(DISH.feijoada);
  });

  it('UX-02F: history search by dish name, without accents, announces when nothing matches', async () => {
    setup({ initialView: 'history' });
    const search = await screen.findByLabelText('Buscar prato no histórico');

    fireEvent.changeText(search, 'FEIJÔ');
    expect(screen.getAllByRole('button', { name: /^Feijoada, nota/ })).toHaveLength(2);
    expect(screen.queryByText('Nenhum preparo encontrado.')).toBeNull();

    fireEvent.changeText(search, 'lamen');
    expect(screen.queryByRole('button', { name: /^Feijoada, nota/ })).toBeNull();
    const status = screen.getByTestId('history-results-status');
    expect(status.props.accessibilityLiveRegion).toBe('polite');
    expect(within(status).getByText('Nenhum preparo encontrado.')).toBeTruthy();
  });

  it('RN01: a record of a dish that left the catalog has no recipe to open', async () => {
    setup({
      initialView: 'history',
      load: async () =>
        buildProgressModel(
          snapshot([{ id: 'r9', dishId: 'gone', score: 6, date: '2026-11-20T12:00:00.000Z' }], []),
        ),
    });

    fireEvent.press(await screen.findByTestId('history-r9'));
    const sheet = within(screen.getByTestId('history-sheet'));
    expect(sheet.getByText('Prato indisponível')).toBeTruthy();
    expect(sheet.queryByText('Relato')).toBeNull();
    expect(sheet.queryByRole('button', { name: 'Ver receita' })).toBeNull();
  });

  it('switching segments changes the sub-view and marks it selected', async () => {
    setup();
    await screen.findByText('Faltam 3');

    fireEvent.press(screen.getByTestId('segment-badges'));

    expect(await screen.findByText('PRÓXIMOS MARCOS')).toBeTruthy();
    expect(screen.getByTestId('segment-badges').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('empty: the forgotten pot with two buttons, no underlined link; badges still show the milestones', async () => {
    const empty = async () => buildProgressModel(snapshot([], []));
    const { onGoToDiscover, onGoToKitchen } = setup({ load: empty });

    expect(await screen.findByText('Sua coleção começa no primeiro prato avaliado.')).toBeTruthy();
    expect(screen.getByText('PANELA VAZIA')).toBeTruthy();
    expect(screen.queryByLabelText(/prato/)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Descobrir pratos' }));
    fireEvent.press(screen.getByRole('button', { name: 'Ir para a Cozinha' }));
    expect(screen.queryByRole('link')).toBeNull();
    expect(onGoToDiscover).toHaveBeenCalled();
    expect(onGoToKitchen).toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('segment-badges'));
    expect(await screen.findByLabelText(/^Primeiro prato, 0 de 1/)).toBeTruthy();
    expect(screen.queryByText('Sua coleção começa no primeiro prato avaliado.')).toBeNull();
    expect(screen.queryByText('CONQUISTADOS')).toBeNull();
  });

  it('a local read failure shows the burnt pot as one alert and retries', async () => {
    let fail = true;
    setup({
      load: async () => {
        if (fail) throw new Error('locked');
        return buildProgressModel(snapshot());
      },
    });

    expect(
      await screen.findByRole('alert', { name: 'Não deu para abrir sua coleção. Tente de novo.' }),
    ).toBeTruthy();
    expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
    expect(screen.queryByTestId('segment-cuisines')).toBeNull();
    fail = false;
    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Faltam 3')).toBeTruthy();
  });

  it('GAM-03: registered badge art replaces the placeholder on the medal', async () => {
    const TestBadgeSvg: FC<SvgProps> = (props) => <View {...props} />;
    const registry = BADGE_ICONS as Record<string, FC<SvgProps>>;
    registry['earned-emblem'] = TestBadgeSvg;

    try {
      const [first, ...rest] = CATALOG.badgeDefinitions;
      setup({
        initialView: 'badges',
        load: async () =>
          buildProgressModel({
            ...snapshot(),
            catalog: {
              ...CATALOG,
              badgeDefinitions: [{ ...first!, iconKey: 'earned-emblem' }, ...rest],
            },
          }),
      });

      const medal = await screen.findByTestId(`earned-${BADGE.firstDish}`);
      expect(
        within(medal).getByTestId('badge-icon-earned-emblem', { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(
        within(medal).queryByTestId('medal-placeholder', { includeHiddenElements: true }),
      ).toBeNull();
    } finally {
      delete registry['earned-emblem'];
    }
  });
});
