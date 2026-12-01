import { Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { DishThumb, IngredientRow, StepItem, SwapButton } from '../../../src/shared/ui';

describe('DishThumb', () => {
  it('draws the vector placeholder when there is no photo', () => {
    render(<DishThumb accessibilityLabel="Tian provençal" />);
    expect(screen.getByTestId('dish-thumb-placeholder')).toBeTruthy();
    expect(screen.getByLabelText('Tian provençal')).toBeTruthy();
  });

  it.each(['thumb', 'cover'] as const)('%s shows the photo when given', (variant) => {
    render(
      <DishThumb
        image={{ uri: 'file:///dish.webp' }}
        variant={variant}
        accessibilityLabel="Foto"
      />,
    );
    expect(screen.queryByTestId('dish-thumb-placeholder')).toBeNull();
    expect(screen.getByRole('image', { name: 'Foto' })).toBeTruthy();
  });
});

describe('IngredientRow', () => {
  it('default shows name and quantity without the allergen tag', () => {
    render(<IngredientRow name="Berinjela" quantity="1 média" />);
    expect(screen.getByText('Berinjela')).toBeTruthy();
    expect(screen.getByText('1 média')).toBeTruthy();
    expect(screen.queryByText('Contém alérgeno do seu perfil')).toBeNull();
  });

  it('restricted adds the fixed allergen note (text, not only color)', () => {
    render(<IngredientRow name="Queijo" quantity="100 g" restricted />);
    expect(screen.getByText('Contém alérgeno do seu perfil')).toBeTruthy();
  });

  it('reads quantity, name and note as one item', () => {
    render(
      <IngredientRow
        name="Queijo"
        quantity="100 g"
        restricted
        restrictedNote="Leite · está nas suas restrições"
      />,
    );
    expect(screen.getByLabelText('100 g, Queijo, Leite · está nas suas restrições')).toBeTruthy();
  });

  it.each([
    // Default font: a fixed column, so names line up ("3 colheres / de sopa").
    [1, true],
    // 150%+ (§1.6): the quantity goes above the name, full width.
    [2, false],
  ])('fontScale %s → quantity in a fixed column: %s', (fontScale, column) => {
    const dimensions = jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 360, height: 760, scale: 3, fontScale });
    render(<IngredientRow name="Molho shoyu" quantity="3 colheres de sopa" />);
    const quantity = screen.getByText('3 colheres de sopa');
    if (column) expect(quantity).toHaveStyle({ width: 96 });
    else expect(quantity).not.toHaveStyle({ width: 96 });
    dimensions.mockRestore();
  });

  it('renders the trailing swap button', () => {
    const onPress = jest.fn();
    render(
      <IngredientRow
        name="Berinjela"
        trailing={<SwapButton onPress={onPress} accessibilityLabel="Ver trocas para Berinjela" />}
      />,
    );
    fireEvent.press(screen.getByRole('button', { name: 'Ver trocas para Berinjela' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('StepItem', () => {
  it.each([
    ['default', 'Passo 1: Separe os ingredientes.'],
    ['done', 'Passo 1, feito: Separe os ingredientes.'],
    ['next', 'Passo 1: Separe os ingredientes.'],
    ['current', 'Passo 1, atual: Separe os ingredientes.'],
  ] as const)('%s reads "%s"', (state, spoken) => {
    render(<StepItem number={1} text="Separe os ingredientes." state={state} />);
    expect(screen.getByLabelText(spoken)).toBeTruthy();
  });

  it('reads the step count on the current step and marks it selected (ACESSIBILIDADE.md)', () => {
    render(<StepItem number={2} total={3} text="Refogue." state="current" />);
    expect(screen.getByLabelText('Passo 2 de 3, atual: Refogue.')).toBeSelected();
  });

  it('is a button that jumps to the step when it has onPress', () => {
    const onPress = jest.fn();
    render(<StepItem number={3} text="Sirva." state="next" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button', { name: 'Passo 3: Sirva.' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is plain text without onPress', () => {
    render(<StepItem number={1} text="Sirva." />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
