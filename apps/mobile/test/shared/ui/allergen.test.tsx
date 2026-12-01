import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  AllergenScopeBanner,
  AllergenSeal,
  AllergenTag,
  FailClosedAlert,
  restrictedIngredientText,
} from '../../../src/shared/ui';

describe('AllergenSeal (§1.4b)', () => {
  it.each([
    ['verified', 'Verificado', 'Alérgenos: verificado'],
    ['source_declared', 'Declarado pela fonte', 'Alérgenos: declarado pela fonte'],
    ['unverified', 'Não verificado', 'Alérgenos: não verificado'],
  ] as const)('%s shows "%s" and reads "%s"', (state, label, spoken) => {
    render(<AllergenSeal state={state} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByLabelText(spoken)).toBeTruthy();
  });

  it('compact hides the text but keeps the full spoken label', () => {
    render(<AllergenSeal state="unverified" compact />);
    expect(screen.queryByText('Não verificado')).toBeNull();
    expect(screen.getByLabelText('Alérgenos: não verificado')).toBeTruthy();
  });

  it('becomes a button when the screen offers the explanation sheet', () => {
    const onPress = jest.fn();
    render(<AllergenSeal state="verified" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button', { name: 'Alérgenos: verificado' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('AllergenScopeBanner (§1.4a)', () => {
  it.each(['default', 'compact'] as const)('%s shows the fixed RN16 text', (size) => {
    render(<AllergenScopeBanner size={size} />);
    expect(
      screen.getByText('Checamos os principais alérgenos. Confira sempre o rótulo.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('FailClosedAlert (§1.4c)', () => {
  it('names a single matched allergen', () => {
    render(<FailClosedAlert reasons={['allergen_match']} matchedAllergens={['amendoim']} />);
    expect(screen.getByText('Compatibilidade não confirmada')).toBeTruthy();
    expect(
      screen.getByText('Esta receita contém Amendoim, que está nas suas restrições.'),
    ).toBeTruthy();
  });

  it('lists several matched allergens in plural', () => {
    render(
      <FailClosedAlert
        reasons={['allergen_match']}
        matchedAllergens={['amendoim', 'soja', 'ovo']}
      />,
    );
    expect(
      screen.getByText('Esta receita contém Amendoim, Soja e Ovos, que estão nas suas restrições.'),
    ).toBeTruthy();
  });

  it('still reports a match when the codes are missing', () => {
    render(<FailClosedAlert reasons={['allergen_match']} />);
    expect(
      screen.getByText('Esta receita contém alérgenos que estão nas suas restrições.'),
    ).toBeTruthy();
  });

  it.each([
    [['allergen_state_unverified'], 'Os alérgenos desta receita ainda não foram verificados.'],
    [['empty_allergens_unconfirmed'], 'Os alérgenos desta receita ainda não foram verificados.'],
    [['invalid_allergen_code'], 'Os alérgenos desta receita ainda não foram verificados.'],
    [
      ['source_declared_unconfirmed'],
      'A lista de alérgenos vem da fonte original e não foi confirmada pela curadoria.',
    ],
  ] as const)('%j → "%s"', (reasons, text) => {
    render(<FailClosedAlert reasons={reasons} />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('default is one alert read whole, with no close button', () => {
    render(<FailClosedAlert reasons={['allergen_state_unverified']} />);
    expect(
      screen.getByRole('alert', {
        name: 'Compatibilidade não confirmada. Os alérgenos desta receita ainda não foram verificados.',
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('compact repeats only the title, not as a second alert, with no close button', () => {
    render(<FailClosedAlert reasons={['allergen_state_unverified']} size="compact" />);
    expect(screen.getByLabelText('Compatibilidade não confirmada')).toBeTruthy();
    expect(
      screen.queryByText('Os alérgenos desta receita ainda não foram verificados.'),
    ).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('AllergenTag', () => {
  it('shows the fixed text', () => {
    render(<AllergenTag />);
    expect(screen.getByText('Contém alérgeno do seu perfil')).toBeTruthy();
  });
});

describe('restrictedIngredientText (A06)', () => {
  it.each([
    [['amendoim'], 'Amendoim · está nas suas restrições'],
    [['amendoim', 'soja'], 'Amendoim e Soja · estão nas suas restrições'],
    [[], 'Contém alérgeno do seu perfil'],
  ] as const)('%j → "%s"', (codes, text) => {
    expect(restrictedIngredientText(codes)).toBe(text);
  });
});
