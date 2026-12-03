import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';
import type {
  CookingDish,
  KitchenCandidate,
  KitchenView,
  RecipeFeature,
  StartCookingResult,
} from '../../src/features/recipe/domain';
import { KitchenScreen } from '../../src/features/recipe/ui/kitchen/KitchenScreen';
import { BASE_DISH_ID, DISH_ID } from './fixtures';

const THIRD_DISH_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function cookingDish(overrides: Partial<CookingDish> = {}): CookingDish {
  return {
    dishId: DISH_ID,
    name: 'Pad Thai',
    photoUri: null,
    currentStep: 1,
    stepCount: 4,
    allergenState: 'verified',
    alert: null,
    ...overrides,
  };
}

function candidate(overrides: Partial<KitchenCandidate> = {}): KitchenCandidate {
  return {
    suggestionId: 's-1',
    dishId: BASE_DISH_ID,
    name: 'Aglio e Olio',
    cuisineName: 'Italiana',
    prepTimeMinutes: 20,
    allergenState: 'verified',
    photoUri: null,
    ...overrides,
  };
}

function setup(
  views: KitchenView[],
  start: (dishId: string) => Promise<StartCookingResult> = async () => ({ status: 'started' }),
) {
  const queue = [...views];
  const kitchen: Pick<RecipeFeature, 'loadKitchen' | 'startCooking'> = {
    loadKitchen: jest.fn(async () => (queue.length > 1 ? queue.shift()! : queue[0]!)),
    startCooking: jest.fn(start),
  };
  const callbacks = { onOpenRecipe: jest.fn(), onFinish: jest.fn(), onGoToDiscover: jest.fn() };
  const ui = (refreshKey: number) => (
    <KitchenScreen kitchen={kitchen} refreshKey={refreshKey} {...callbacks} />
  );
  const view = render(ui(0));
  return { kitchen, ...callbacks, refocus: (key: number) => view.rerender(ui(key)) };
}

const tab = (name: string) => screen.getByRole('tab', { name });

function reduceMotion(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
}

afterEach(() => jest.restoreAllMocks());

describe('KitchenScreen (UX-01C, §6, #81)', () => {
  it('shows a skeleton while the local copy is read', async () => {
    setup([{ cooking: [], candidates: [candidate()] }]);

    expect(screen.getByTestId('kitchen-skeleton')).toBeTruthy();
    expect(await screen.findByText('Aglio e Olio')).toBeTruthy();
  });

  it('opens on "Em preparo" when something is cooking', async () => {
    const { onOpenRecipe, onFinish } = setup([
      { cooking: [cookingDish()], candidates: [candidate()] },
    ]);

    expect(await screen.findByText('Passo 2 de 4')).toBeTruthy();
    expect(tab('Em preparo')).toBeSelected();
    expect(screen.queryByText('Aglio e Olio')).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Continuar Pad Thai' }));
    fireEvent.press(screen.getByRole('button', { name: 'Concluir Pad Thai' }));
    expect(onOpenRecipe).toHaveBeenCalledWith(DISH_ID);
    expect(onFinish).toHaveBeenCalledWith(DISH_ID);
  });

  it('keeps the compact fail-closed alert on a cooking dish (A06)', async () => {
    setup([
      {
        cooking: [
          cookingDish({
            allergenState: 'unverified',
            alert: { reasons: ['allergen_state_unverified'], matchedAllergens: [] },
          }),
        ],
        candidates: [],
      },
    ]);

    // Visible without a tap, and the end of the card's single screen reader label.
    expect(
      await screen.findByText('Compatibilidade não confirmada', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText('Pad Thai, passo 2 de 4. Compatibilidade não confirmada'),
    ).toBeTruthy();
    expect(screen.getByTestId('allergen-seal-unverified')).toBeTruthy();
  });

  it('switches between the two segments', async () => {
    setup([{ cooking: [cookingDish()], candidates: [candidate()] }]);
    await screen.findByText('Pad Thai');

    fireEvent.press(tab('Candidatas'));

    expect(screen.getByText('Aglio e Olio')).toBeTruthy();
    expect(screen.getByText('Italiana')).toBeTruthy();
    expect(screen.queryByText('Pad Thai')).toBeNull();
    // Something is already cooking: no candidate gets the primary CTA.
    expect(screen.getByRole('button', { name: 'Cozinhar Aglio e Olio' })).toBeTruthy();
  });

  it('opens on "Candidatas" when nothing is cooking, with one short line under the other tab', async () => {
    setup([{ cooking: [], candidates: [candidate()] }]);

    expect(await screen.findByText('Aglio e Olio')).toBeTruthy();
    expect(tab('Candidatas')).toBeSelected();

    fireEvent.press(tab('Em preparo'));
    expect(screen.getByText('Nada em preparo.')).toBeTruthy();
  });

  it('shows only the empty state, pointing to Discover, when there is nothing at all', async () => {
    const { onGoToDiscover } = setup([{ cooking: [], candidates: [] }]);

    expect(await screen.findByText('Nenhum prato ainda')).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Descobrir pratos' }));
    expect(onGoToDiscover).toHaveBeenCalled();
  });

  it('downloads and opens the recipe on "Cozinhar", then lands on "Em preparo"', async () => {
    const { kitchen, onOpenRecipe, refocus } = setup([
      { cooking: [], candidates: [candidate()] },
      { cooking: [cookingDish({ dishId: BASE_DISH_ID, name: 'Aglio e Olio' })], candidates: [] },
    ]);

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));

    await waitFor(() => expect(onOpenRecipe).toHaveBeenCalledWith(BASE_DISH_ID));
    expect(kitchen.startCooking).toHaveBeenCalledWith(BASE_DISH_ID);

    refocus(1);
    expect(await screen.findByText('Passo 2 de 4')).toBeTruthy();
    expect(tab('Em preparo')).toBeSelected();
  });

  it('shows "Baixando…" on the tapped card while the others stay tappable', async () => {
    let finish: (result: StartCookingResult) => void = () => undefined;
    const { kitchen } = setup(
      [
        {
          cooking: [],
          candidates: [
            candidate(),
            candidate({ suggestionId: 's-2', dishId: THIRD_DISH_ID, name: 'Shakshuka' }),
          ],
        },
      ],
      (dishId) =>
        dishId === BASE_DISH_ID
          ? new Promise((resolve) => (finish = resolve))
          : Promise.resolve({ status: 'offline' }),
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));

    const busy = await screen.findByRole('button', { name: 'Baixando Aglio e Olio' });
    expect(within(busy).getByText('Baixando…')).toBeTruthy();
    expect(screen.getByTestId('download-bar', { includeHiddenElements: true })).toBeTruthy();
    expect(busy).toBeDisabled();
    fireEvent.press(busy);
    expect(kitchen.startCooking).toHaveBeenCalledTimes(1);

    const other = within(screen.getByTestId('candidate-card-s-2'));
    fireEvent.press(other.getByRole('button', { name: 'Cozinhar Shakshuka' }));
    await waitFor(() => expect(kitchen.startCooking).toHaveBeenCalledWith(THIRD_DISH_ID));

    finish({ status: 'started' });
    await waitFor(() => expect(screen.queryByText('Baixando…')).toBeNull());
  });

  it('keeps the candidate and explains inline when there is no network', async () => {
    const { onOpenRecipe } = setup([{ cooking: [], candidates: [candidate()] }], async () => ({
      status: 'offline',
    }));

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));

    expect(await screen.findByText('Sem conexão. Tente de novo.')).toBeTruthy();
    expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
    expect(screen.getByRole('alert', { name: 'Sem conexão. Tente de novo.' })).toBeTruthy();
    expect(screen.getByText('Aglio e Olio')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar novamente Aglio e Olio' })).toBeEnabled();
    expect(onOpenRecipe).not.toHaveBeenCalled();
  });

  it('says so when the dish is gone', async () => {
    setup([{ cooking: [], candidates: [candidate()] }], async () => ({ status: 'not-found' }));

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));

    expect(await screen.findByText('Este prato não está mais disponível.')).toBeTruthy();
  });

  it('offers a retry when the local copy cannot be read', async () => {
    reduceMotion(true);
    const loadKitchen = jest
      .fn<Promise<KitchenView>, []>()
      .mockRejectedValueOnce(new Error('locked'))
      .mockResolvedValue({ cooking: [], candidates: [candidate()] });
    render(
      <KitchenScreen
        kitchen={{ loadKitchen, startCooking: jest.fn() }}
        refreshKey={0}
        onOpenRecipe={jest.fn()}
        onFinish={jest.fn()}
        onGoToDiscover={jest.fn()}
      />,
    );

    expect(
      await screen.findByRole('alert', { name: 'Não deu para abrir sua cozinha. Tente de novo.' }),
    ).toBeTruthy();
    expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText('Aglio e Olio')).toBeTruthy();
  });

  it('ignores an older read that finishes after a newer one', async () => {
    let resolveStale!: (view: KitchenView) => void;
    const loadKitchen = jest
      .fn<Promise<KitchenView>, []>()
      .mockReturnValueOnce(new Promise((resolve) => (resolveStale = resolve)))
      .mockResolvedValue({ cooking: [cookingDish()], candidates: [] });
    const props = {
      kitchen: { loadKitchen, startCooking: jest.fn() },
      onOpenRecipe: jest.fn(),
      onFinish: jest.fn(),
      onGoToDiscover: jest.fn(),
    };
    const view = render(<KitchenScreen {...props} refreshKey={0} />);
    view.rerender(<KitchenScreen {...props} refreshKey={1} />);
    expect(await screen.findByText('Pad Thai')).toBeTruthy();

    await act(async () => resolveStale({ cooking: [], candidates: [candidate()] }));

    expect(screen.getByText('Pad Thai')).toBeTruthy();
    expect(screen.queryByText('Aglio e Olio')).toBeNull();
  });
});

describe('KitchenScreen — UX-02C visuals and screen reader (#139)', () => {
  it('reads each card as one item and names the dish on every action', async () => {
    setup([
      {
        cooking: [cookingDish()],
        candidates: [candidate()],
      },
    ]);

    expect(await screen.findByLabelText('Pad Thai, passo 2 de 4')).toBeTruthy();
    expect(
      screen.queryByText('Compatibilidade não confirmada', { includeHiddenElements: true }),
    ).toBeNull();
    expect(screen.getByRole('header', { name: 'Cozinha' })).toBeTruthy();
    expect(screen.getByText('SUAS PANELAS')).toBeTruthy();

    fireEvent.press(tab('Candidatas'));
    expect(
      screen.getByRole('button', { name: 'Ver receita de Aglio e Olio, Italiana, 20 minutos' }),
    ).toBeTruthy();
    expect(tab('Candidatas')).toBeSelected();
    expect(tab('Em preparo')).not.toBeSelected();
    // RN12: no counters, the tab names are exactly the section names.
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel ?? '')).not.toContain(
      expect.stringMatching(/\d/),
    );
    expect(screen.queryByText(/^\d+$/)).toBeNull();
  });

  it('opens the seal sheet with the fail-closed title and reason on an alerted dish (A06)', async () => {
    setup([
      {
        cooking: [
          cookingDish({
            allergenState: 'unverified',
            alert: { reasons: ['allergen_state_unverified'], matchedAllergens: [] },
          }),
        ],
        candidates: [],
      },
    ]);

    fireEvent.press(await screen.findByRole('button', { name: 'Alérgenos: não verificado' }));

    expect(screen.getByRole('header', { name: 'Compatibilidade não confirmada' })).toBeTruthy();
    expect(
      screen.getByText('Os alérgenos desta receita ainda não foram verificados.'),
    ).toBeTruthy();
  });

  it('opens the plain seal meaning for a candidate', async () => {
    setup([{ cooking: [], candidates: [candidate()] }]);

    fireEvent.press(await screen.findByRole('button', { name: 'Alérgenos: verificado' }));

    expect(screen.getByRole('header', { name: 'Verificado' })).toBeTruthy();
  });

  it('announces the download and its failure', async () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    setup([{ cooking: [], candidates: [candidate()] }], async () => {
      throw new Error('server error');
    });

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));

    expect(await screen.findByText('Não deu para baixar. Tente de novo.')).toBeTruthy();
    expect(speak).toHaveBeenCalledWith('Baixando Aglio e Olio');
    expect(speak).toHaveBeenCalledWith('Não deu para baixar. Tente de novo.');
  });

  it('with "reduce motion", opens the recipe right away without the flight', async () => {
    reduceMotion(true);
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const { onOpenRecipe } = setup([{ cooking: [], candidates: [candidate()] }]);

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));

    await waitFor(() => expect(onOpenRecipe).toHaveBeenCalledWith(BASE_DISH_ID));
    expect(screen.queryByTestId('flying-card', { includeHiddenElements: true })).toBeNull();
    expect(speak).toHaveBeenCalledWith('Abrindo a receita');
    expect(tab('Em preparo')).toBeSelected();
  });

  it('shows the forgotten pot with the empty texts, hidden from screen readers', async () => {
    setup([{ cooking: [], candidates: [] }]);

    expect(await screen.findByRole('header', { name: 'Nenhum prato ainda' })).toBeTruthy();
    expect(screen.getByText('PANELA VAZIA')).toBeTruthy();
    expect(screen.getByText('Aprove pratos em Descobrir.')).toBeTruthy();
    expect(screen.queryByRole('image')).toBeNull();
  });

  it('stacks "Concluir" and "Continuar" at large system fonts', async () => {
    const dimensions = jest.requireActual('react-native').Dimensions;
    jest
      .spyOn(dimensions, 'get')
      .mockReturnValue({ width: 360, height: 760, scale: 2, fontScale: 2 });
    setup([{ cooking: [cookingDish()], candidates: [] }]);

    await screen.findByRole('button', { name: 'Continuar Pad Thai' });
    expect(screen.getByTestId(`cooking-actions-${DISH_ID}`)).not.toHaveStyle({
      flexDirection: 'row',
    });
    // The name wraps as far as it needs instead of being cut (200% check).
    expect(screen.getByText('Pad Thai').props.numberOfLines).toBeUndefined();
  });

  it('moves the screen reader to the title every time the tab gains focus', async () => {
    jest.useFakeTimers();
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => {});
    const { refocus } = setup([{ cooking: [cookingDish()], candidates: [] }]);
    await act(async () => {
      await Promise.resolve();
    });
    act(() => jest.runOnlyPendingTimers());
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), 'focus');

    // Earlier suites may leave real timers behind; count only what this refocus causes.
    focus.mockClear();
    refocus(1);
    act(() => jest.runOnlyPendingTimers());
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), 'focus');
    jest.useRealTimers();
  });

  it('passes kitchenEmpty to the injected planSection slot without cross-importing routine (A1)', async () => {
    const kitchen: Pick<RecipeFeature, 'loadKitchen' | 'startCooking'> = {
      loadKitchen: jest.fn(async () => ({ cooking: [], candidates: [] })),
      startCooking: jest.fn(async () => ({ status: 'started' as const })),
    };
    render(
      <KitchenScreen
        kitchen={kitchen}
        refreshKey={0}
        onOpenRecipe={jest.fn()}
        onFinish={jest.fn()}
        onGoToDiscover={jest.fn()}
        renderPlanSection={({ kitchenEmpty }) => (
          <Text testID="plan-slot">{kitchenEmpty ? 'empty' : 'filled'}</Text>
        )}
      />,
    );

    expect(await screen.findByText('Nenhum prato ainda')).toBeTruthy();
    expect(screen.getByTestId('plan-slot')).toHaveTextContent('empty');
  });

  describe('opening recipe from candidate cards (UX-09, #194)', () => {
    it('opens the recipe on header press without calling startCooking', async () => {
      const { kitchen, onOpenRecipe } = setup([{ cooking: [], candidates: [candidate()] }]);

      fireEvent.press(
        await screen.findByRole('button', {
          name: 'Ver receita de Aglio e Olio, Italiana, 20 minutos',
        }),
      );

      expect(onOpenRecipe).toHaveBeenCalledWith(BASE_DISH_ID);
      expect(kitchen.startCooking).not.toHaveBeenCalled();
    });

    it('keeps AllergenSeal independent from opening the recipe', async () => {
      const { onOpenRecipe } = setup([{ cooking: [], candidates: [candidate()] }]);

      fireEvent.press(await screen.findByTestId('allergen-seal-verified'));

      expect(screen.getByText('A curadoria conferiu os alérgenos desta receita.')).toBeTruthy();
      expect(onOpenRecipe).not.toHaveBeenCalled();
    });

    it('disables opening the candidate card while its download is in flight', async () => {
      let resolveStart!: (value: StartCookingResult) => void;
      const { onOpenRecipe } = setup(
        [{ cooking: [], candidates: [candidate()] }],
        () =>
          new Promise<StartCookingResult>((resolve) => {
            resolveStart = resolve;
          }),
      );

      fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar Aglio e Olio' }));
      await screen.findByRole('button', { name: 'Baixando Aglio e Olio' });

      const header = screen.getByTestId('candidate-open-s-1');
      expect(header).toBeDisabled();
      fireEvent.press(header);
      expect(onOpenRecipe).not.toHaveBeenCalled();

      reduceMotion(true);
      await act(async () => {
        resolveStart({ status: 'started' });
      });
      expect(onOpenRecipe).toHaveBeenCalledTimes(1);
    });
  });
});
