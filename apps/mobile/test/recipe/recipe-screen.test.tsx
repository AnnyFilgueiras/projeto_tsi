import type { AllergenCode } from '@panelada/allergen-rules/rules';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { AccessibilityInfo, Image } from 'react-native';
import {
  evaluateRecipeSafety,
  type Recipe,
  type RecipeFeature,
  type RecipeView,
} from '../../src/features/recipe/domain';
import { photoFrameRatio } from '../../src/features/recipe/ui/RecipeHeader';
import { RecipeScreen, type RecipeScreenProps } from '../../src/features/recipe/ui/RecipeScreen';
import { BASE_DISH_ID, DISH_ID, PEANUT_ID, recipe } from './fixtures';

jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));

function downloaded(
  options: {
    data?: Recipe;
    restrictions?: AllergenCode[];
    currentStep?: number | null;
    locked?: boolean;
  } = {},
): RecipeView {
  const data = options.data ?? recipe();
  const restrictions = options.restrictions ?? [];
  return {
    status: 'downloaded',
    recipe: data,
    safety: evaluateRecipeSafety(data, restrictions),
    restrictions,
    evolution: options.locked
      ? { locked: true, baseDish: { id: BASE_DISH_ID, name: 'Aglio e Olio' } }
      : { locked: false, baseDish: null },
    cuisineName: 'Tailandesa',
    photoUri: null,
    downloadedAt: new Date('2026-11-23T09:30:00.000Z'),
    currentStep: options.currentStep === undefined ? null : options.currentStep,
  };
}

const remote = (view: RecipeView = downloaded()) => ({ ...view, status: 'remote' }) as RecipeView;

function setup(
  views: RecipeView[],
  start: Awaited<ReturnType<RecipeFeature['startCooking']>> = {
    status: 'started',
  },
) {
  const queue = [...views];
  const recipes = {
    loadRecipe: jest.fn(async () => (queue.length > 1 ? queue.shift()! : queue[0]!)),
    startCooking: jest.fn(async () => start),
    saveStep: jest.fn(async () => undefined),
  };
  const callbacks = { onBack: jest.fn(), onOpenDish: jest.fn(), onRate: jest.fn() };
  const ui = (props: Partial<RecipeScreenProps> = {}) => (
    <RecipeScreen dishId={DISH_ID} recipes={recipes} {...callbacks} {...props} />
  );
  const view = render(ui());
  return {
    recipes,
    ...callbacks,
    rerender: (props: Partial<RecipeScreenProps>) => view.rerender(ui(props)),
  };
}

const tab = (name: string) => screen.getByRole('tab', { name });

function reduceMotion(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
}

beforeEach(() => jest.mocked(useKeepAwake).mockClear());
afterEach(() => jest.restoreAllMocks());

describe('RecipeScreen (UX-02D, 08-receita.html)', () => {
  it('shows the fail-closed alert first, read whole, and repeats its title above the action (A06)', async () => {
    setup([downloaded({ restrictions: ['amendoim'], currentStep: 0 })]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveAccessibleName(
      'Compatibilidade não confirmada. Esta receita contém Amendoim, que está nas suas restrições.',
    );
    // The repeat is not a second alert, so the reader does not hear it twice.
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByTestId('fail-closed-alert-compact')).toHaveAccessibleName(
      'Compatibilidade não confirmada',
    );

    fireEvent.press(tab('Ingredientes'));
    expect(screen.getByText('Amendoim · está nas suas restrições')).toBeTruthy();
  });

  it('names the missing verification for an unverified recipe', async () => {
    setup([downloaded({ data: recipe({ allergenState: 'unverified' }), restrictions: ['ovo'] })]);

    expect(
      await screen.findByText('Os alérgenos desta receita ainda não foram verificados.'),
    ).toBeTruthy();
  });

  it('never alerts a user without restrictions but always shows the seal', async () => {
    setup([downloaded()]);

    expect(await screen.findByLabelText('Alérgenos: verificado')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/nas suas restrições/)).toBeNull();
    expect(screen.getByText('Disponível offline')).toBeTruthy();
  });

  it('heads the page with the dish name, source, timing and cuisine', async () => {
    setup([downloaded()]);

    expect(await screen.findByRole('header', { name: 'Pad Thai' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Receita adaptada de Receitas da Vó' })).toBeTruthy();
    expect(screen.getByLabelText('30 minutos, Média')).toBeTruthy();
    expect(screen.getByText('Tailandesa')).toBeTruthy();
    // D2 (#140): no download date on the page; the pill already says it works offline.
    expect(screen.queryByText(/Baixada/)).toBeNull();
  });

  it.each([
    // Curated ratios (ADR-012) show whole.
    [1600, 900, 16 / 9],
    [1024, 768, 4 / 3],
    // Off-standard photos are clamped to the range, cropping as little as possible.
    [3000, 1000, 16 / 9],
    [1024, 1024, 4 / 3],
    [768, 1024, 4 / 3],
    // Unknown size keeps the default frame.
    [0, 0, 16 / 9],
  ])('a %sx%s photo gets a %s frame', (width, height, ratio) => {
    expect(photoFrameRatio(width, height)).toBeCloseTo(ratio);
  });

  it('sizes the photo frame from the downloaded file', async () => {
    jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => success?.(1024, 768));
    const view = downloaded();
    setup([{ ...view, photoUri: 'file:///photo.webp' } as RecipeView]);

    await waitFor(() =>
      expect(screen.getByTestId('recipe-photo')).toHaveStyle({ aspectRatio: 4 / 3 }),
    );
  });

  it('moves the declared allergens into the seal sheet (D2)', async () => {
    setup([
      downloaded({
        data: recipe({ allergens: ['trigo_centeio_cevada_aveia', 'leite', 'lactose'] }),
      }),
    ]);

    fireEvent.press(await screen.findByLabelText('Alérgenos: verificado'));

    expect(screen.getByText('A curadoria conferiu os alérgenos desta receita.')).toBeTruthy();
    expect(screen.getByText('Contém: trigo, centeio, cevada e aveia, leite, lactose')).toBeTruthy();
  });

  it('lists only safe swaps and says how many were hidden (RN22)', async () => {
    const data = recipe({
      substitutions: [
        {
          id: 's1',
          ingredientId: PEANUT_ID,
          substituteId: 'i1',
          substituteName: 'Semente de girassol',
          substituteAllergens: [],
          allergenState: 'verified',
          confirmedAllergenFree: true,
        },
        {
          id: 's2',
          ingredientId: PEANUT_ID,
          substituteId: 'i2',
          substituteName: 'Castanha-de-caju',
          substituteAllergens: ['castanha_caju'],
          allergenState: 'verified',
        },
      ],
    });
    setup([downloaded({ data, restrictions: ['castanha_caju'] })]);

    fireEvent.press(await screen.findByRole('button', { name: 'Trocar Amendoim' }));

    const sheet = screen.getByTestId('substitutions-sheet');
    expect(within(sheet).getByText('Semente de girassol')).toBeTruthy();
    expect(within(sheet).queryByText('Castanha-de-caju')).toBeNull();
    expect(
      within(sheet).getByText(
        '1 opção ocultada por conter alérgeno do seu perfil ou não ter verificação.',
      ),
    ).toBeTruthy();
  });

  it('offers "Trocar" only on a restricted ingredient or one with a catalog swap (D1)', async () => {
    setup([downloaded({ restrictions: ['amendoim'] })]);

    fireEvent.press(await screen.findByRole('button', { name: 'Trocar Amendoim' }));
    expect(screen.queryByRole('button', { name: 'Trocar Talharim de arroz' })).toBeNull();
    // A restricted ingredient without swaps says so plainly instead of hiding the option.
    expect(screen.getByText('Nenhum substituto seguro cadastrado')).toBeTruthy();
  });

  it('reads each ingredient as one item, quantity first', async () => {
    setup([downloaded()]);

    expect(await screen.findByLabelText('200 g, Talharim de arroz')).toBeTruthy();
    expect(screen.queryByText('UTENSÍLIOS')).toBeNull();
  });

  it('lists the utensils as tags when the recipe has them', async () => {
    setup([downloaded({ data: recipe({ utensils: [{ id: 'u1', name: 'Wok' }] }) })]);

    expect(await screen.findByText('UTENSÍLIOS')).toBeTruthy();
    expect(screen.getByText('Wok')).toBeTruthy();
  });

  it('saves every step move, keeps the step across tabs and resumes from Ingredientes', async () => {
    const { recipes } = setup([downloaded({ currentStep: 1 })]);

    expect(await screen.findByText('Passo 2 de 4')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Próximo passo' }));
    expect(recipes.saveStep).toHaveBeenLastCalledWith(DISH_ID, 2);

    fireEvent.press(tab('Ingredientes'));
    fireEvent.press(screen.getByRole('button', { name: 'Continuar no passo 3' }));
    expect(screen.getByText('Passo 3 de 4')).toBeTruthy();

    fireEvent.press(screen.getByLabelText(/^Passo 1, feito/));
    expect(recipes.saveStep).toHaveBeenLastCalledWith(DISH_ID, 0);
    expect(screen.getByText('Passo 1 de 4')).toBeTruthy();
  });

  it('reads steps as a list with the current one selected and counted', async () => {
    setup([downloaded({ currentStep: 1 })]);

    expect(await screen.findByLabelText('Passo 2 de 4, atual: Refogue.')).toBeSelected();
    expect(screen.getByLabelText('Passo 1, feito: Hidrate o talharim.')).toBeTruthy();
    expect(screen.getByLabelText('Passo 3: Misture.')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Passo 2 de 4' })).toBeTruthy();
  });

  it('speaks the new step after every move (P1, hands busy)', async () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    setup([downloaded({ currentStep: 1 })]);

    fireEvent.press(await screen.findByRole('button', { name: 'Próximo passo' }));
    expect(speak).toHaveBeenLastCalledWith('Passo 3 de 4. Misture.');

    fireEvent.press(screen.getByRole('button', { name: 'Passo anterior' }));
    expect(speak).toHaveBeenLastCalledWith('Passo 2 de 4. Refogue.');
  });

  it('"Aa" toggles large step text and keeps it across tabs', async () => {
    setup([downloaded({ currentStep: 0 })]);

    const toggle = await screen.findByRole('button', { name: 'Letra grande' });
    expect(toggle).not.toBeSelected();
    fireEvent.press(toggle);
    expect(screen.getByRole('button', { name: 'Letra grande' })).toBeSelected();
    // Visible feedback: the "Aa" alone does not say what it does (#140 review).
    expect(screen.getByText('Letra grande ligada')).toBeTruthy();
    expect(screen.getByText('Hidrate o talharim.')).toHaveStyle({ fontSize: 26 });
    expect(screen.getByText('Refogue.')).toHaveStyle({ fontSize: 18 });

    fireEvent.press(tab('Ingredientes'));
    fireEvent.press(tab('Passo a passo'));
    expect(screen.getByRole('button', { name: 'Letra grande' })).toBeSelected();
  });

  it('offers "Concluir" mid-recipe and "Concluir e avaliar" on the last step', async () => {
    const { onRate } = setup([downloaded({ currentStep: 1 })]);

    fireEvent.press(await screen.findByRole('button', { name: 'Concluir' }));
    expect(onRate).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByLabelText(/^Passo 4:/));
    expect(screen.queryByRole('button', { name: 'Concluir' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Próximo passo' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Concluir e avaliar' }));
    expect(onRate).toHaveBeenCalledTimes(2);
  });

  it('keeps the screen on only in the step-by-step while the recipe is on top', async () => {
    const { rerender } = setup([downloaded({ currentStep: 0 })]);

    await screen.findByText('Passo 1 de 4');
    expect(useKeepAwake).toHaveBeenCalledWith('panelada-recipe-steps');

    jest.mocked(useKeepAwake).mockClear();
    fireEvent.press(tab('Ingredientes'));
    expect(useKeepAwake).not.toHaveBeenCalled();

    fireEvent.press(tab('Passo a passo'));
    jest.mocked(useKeepAwake).mockClear();
    // Rating pushed over the recipe: it stays mounted underneath and must let the screen sleep.
    rerender({ focused: false });
    expect(useKeepAwake).not.toHaveBeenCalled();
  });

  it('disables cooking on a locked evolution, saying why, and opens the base dish (RN02)', async () => {
    const { onOpenDish } = setup([downloaded({ locked: true })]);

    expect(await screen.findByText('Evolução bloqueada')).toBeTruthy();
    expect(screen.getByText('Conclua Aglio e Olio para abrir.')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Iniciar passo a passo. Conclua Aglio e Olio para liberar',
      }),
    ).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Avaliar/ })).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Abrir Aglio e Olio' }));
    expect(onOpenDish).toHaveBeenCalledWith(BASE_DISH_ID);
  });

  it('never lets a locked evolution be cooked or rated from the steps, even with a saved step (RN02)', async () => {
    const { recipes, onRate } = setup([downloaded({ locked: true, currentStep: 1 })]);

    expect(await screen.findByText('Evolução bloqueada')).toBeTruthy();
    fireEvent.press(tab('Passo a passo'));

    expect(screen.queryByTestId('finish-early')).toBeNull();
    expect(screen.queryByTestId('step-track')).toBeNull();
    fireEvent.press(screen.getByTestId('step-3'));
    expect(recipes.saveStep).not.toHaveBeenCalled();
    expect(onRate).not.toHaveBeenCalled();
  });

  it('downloads on "Cozinhar agora", opens the first step and says it works offline', async () => {
    const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const { recipes } = setup([remote(), downloaded({ currentStep: 0 })]);

    expect(screen.queryByText('Disponível offline')).toBeNull();
    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar agora' }));

    expect(await screen.findByText('Passo 1 de 4')).toBeTruthy();
    expect(recipes.startCooking).toHaveBeenCalledWith(DISH_ID);
    expect(screen.getByText('Receita baixada. Funciona sem internet.')).toBeTruthy();
    expect(speak).toHaveBeenCalledWith('Receita baixada. Funciona sem internet.');
  });

  it('keeps the summary and offers a retry when the download fails offline', async () => {
    setup([remote()], { status: 'offline' });

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar agora' }));

    await waitFor(() => expect(screen.getByText('Sem conexão. Tente de novo.')).toBeTruthy());
    expect(screen.getByText('Pad Thai')).toBeTruthy();
    expect(screen.queryByText('Disponível offline')).toBeNull();
  });

  it('clamps a saved step beyond a refreshed recipe with fewer steps', async () => {
    setup([downloaded({ currentStep: 7 })]);

    expect(await screen.findByText('Passo 4 de 4')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Concluir e avaliar' })).toBeTruthy();
  });

  it('shows the burnt pot and retries instead of loading forever when the recipe fails', async () => {
    reduceMotion(true);
    const { recipes } = setup([downloaded()]);
    recipes.loadRecipe.mockRejectedValueOnce(new Error('HTTP 500'));
    screen.unmount();
    render(
      <RecipeScreen
        dishId={DISH_ID}
        recipes={recipes}
        onBack={jest.fn()}
        onOpenDish={jest.fn()}
        onRate={jest.fn()}
      />,
    );

    expect(await screen.findByText('PANELA QUEIMADA')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Não deu para abrir a receita' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('header', { name: 'Pad Thai' })).toBeTruthy();
  });

  it('releases the button and offers a retry when the download fails unexpectedly', async () => {
    const { recipes } = setup([remote()]);
    recipes.startCooking.mockRejectedValueOnce(new Error('HTTP 500'));

    fireEvent.press(await screen.findByRole('button', { name: 'Cozinhar agora' }));

    expect(await screen.findByText('Não deu para baixar. Tente de novo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cozinhar agora' })).toBeEnabled();
  });

  it('shows the offline state when a not-downloaded recipe cannot be fetched', async () => {
    reduceMotion(true);
    const { recipes } = setup([{ status: 'offline' }]);

    expect(await screen.findByRole('header', { name: 'Sem conexão' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    await waitFor(() => expect(recipes.loadRecipe).toHaveBeenCalledTimes(2));
  });

  it('says plainly when the dish left the catalog and goes back', async () => {
    const { onBack } = setup([{ status: 'not-found' }]);

    expect(await screen.findByRole('header', { name: 'Receita não encontrada' })).toBeTruthy();
    // The top bar has its own "Voltar"; the state's action is the last one.
    fireEvent.press(screen.getAllByRole('button', { name: 'Voltar' }).at(-1)!);
    expect(onBack).toHaveBeenCalled();
  });
});
