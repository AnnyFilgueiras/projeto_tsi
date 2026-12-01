import { fireEvent, render, screen } from '@testing-library/react-native';
import { foldForSearch } from '../../../src/shared/format';
import {
  ALLERGEN_GROUPS,
  ALLERGEN_GROUP_ICONS,
  ALLERGEN_LABELS,
  Button,
  CUISINE_ORIGINS,
  SelectableRow,
  cuisineOrigin,
  regionLabel,
} from '../../../src/shared/ui';
import { colors } from '../../../src/shared/theme';

describe('ALLERGEN_GROUP_ICONS', () => {
  it('has one icon per display group, so every chip group has a picture', () => {
    expect(Object.keys(ALLERGEN_GROUP_ICONS).sort()).toEqual([...ALLERGEN_GROUPS].sort());
  });

  it('chip names and kinds tell Leite from Lactose without the old parentheses', () => {
    expect(ALLERGEN_LABELS.leite).toMatchObject({ name: 'Leite', kind: 'alergia à proteína' });
    expect(ALLERGEN_LABELS.lactose).toMatchObject({ name: 'Lactose', kind: 'intolerância' });
    // `label` keeps its one-line form for recipes and the Profile list.
    expect(ALLERGEN_LABELS.lactose.label).toBe('Lactose (intolerância)');
  });
});

describe('cuisine origins', () => {
  it('maps a seed cuisine to its flag and country', () => {
    expect(cuisineOrigin('10000000-0000-4000-8000-000000000005').country).toBe('Japão');
  });

  it('gives an unknown id the generic flag and no country', () => {
    const origin = cuisineOrigin('not-in-the-seed');
    expect(origin.country).toBeUndefined();
    expect(Object.values(CUISINE_ORIGINS)).not.toContain(origin);
  });

  it('writes the region in pt-BR and drops unknown continent codes', () => {
    expect(regionLabel(['asia', 'africa'])).toBe('Ásia e África');
    expect(regionLabel(['europe'])).toBe('Europa');
    expect(regionLabel(['europe', 'asia', 'africa'])).toBe('Europa, Ásia e África');
    expect(regionLabel(['mars'])).toBe('');
  });
});

describe('foldForSearch', () => {
  it('ignores accents and case both ways', () => {
    expect(foldForSearch('Japão')).toBe('japao');
    expect(foldForSearch('PECÃ')).toBe('peca');
  });
});

describe('SelectableRow', () => {
  it('reads title and detail as one checkbox', () => {
    const onPress = jest.fn();
    render(<SelectableRow title="Lactose" detail="intolerância" selected onPress={onPress} />);

    const row = screen.getByRole('checkbox', { name: 'Lactose, intolerância' });
    expect(row).toBeChecked();
    fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('gives the idle row the darker creme when it sits on a surface sheet', () => {
    const row = () => screen.getByRole('checkbox', { name: 'Soja' });
    const { rerender } = render(
      <SelectableRow title="Soja" selected={false} onPress={jest.fn()} />,
    );
    expect(row()).toHaveStyle({ backgroundColor: colors.surface });

    rerender(<SelectableRow title="Soja" selected={false} onPress={jest.fn()} onSurface />);
    expect(row()).toHaveStyle({ backgroundColor: colors.background });

    // Selected keeps its lime fill and green outline either way.
    rerender(<SelectableRow title="Soja" selected onPress={jest.fn()} onSurface />);
    expect(row()).toHaveStyle({
      backgroundColor: colors.primarySoft,
      borderColor: colors.primaryOutline,
    });
  });

  it('does not fire when disabled', () => {
    const onPress = jest.fn();
    render(<SelectableRow title="Soja" selected={false} onPress={onPress} disabled />);
    fireEvent.press(screen.getByRole('checkbox', { name: 'Soja' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('Button count', () => {
  it('shows the count and lets the caller name it for screen readers', () => {
    render(
      <Button
        label="Salvar e continuar"
        count={4}
        accessibilityLabel="Salvar e continuar, 4 itens"
        onPress={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: 'Salvar e continuar, 4 itens' })).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
  });

  it('reads the progress label while busy, without the count', () => {
    render(
      <Button
        label="Salvar e continuar"
        count={4}
        accessibilityLabel="Salvar e continuar, 4 itens"
        loadingLabel="Salvando…"
        onPress={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
    expect(screen.queryByText('4')).toBeNull();
  });
});
