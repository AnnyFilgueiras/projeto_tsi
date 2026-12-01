import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import { Chip, Pill, SegmentedControl } from '../../../src/shared/ui';

describe('Chip', () => {
  it('reports checked state and toggles via onPress', () => {
    const onPress = jest.fn();
    render(
      <>
        <Chip label="Leite" selected={false} onPress={onPress} />
        <Chip label="Ovos" selected onPress={onPress} />
      </>,
    );
    expect(screen.getByRole('checkbox', { name: 'Leite' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Ovos' })).toBeChecked();
    fireEvent.press(screen.getByRole('checkbox', { name: 'Leite' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire when disabled', () => {
    const onPress = jest.fn();
    render(<Chip label="Soja" selected={false} onPress={onPress} disabled />);
    fireEvent.press(screen.getByRole('checkbox', { name: 'Soja' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('SegmentedControl', () => {
  it('selects one option and reports changes by key', () => {
    const onChange = jest.fn();
    render(
      <SegmentedControl
        options={[
          { key: 'ingredients', label: 'Ingredientes' },
          { key: 'steps', label: 'Modo de preparo' },
        ]}
        selectedKey="ingredients"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Ingredientes' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Modo de preparo' })).not.toBeSelected();
    fireEvent.press(screen.getByRole('tab', { name: 'Modo de preparo' }));
    expect(onChange).toHaveBeenCalledWith('steps');
  });

  it('200% font: scrolls the chosen segment into view when it is off screen', () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
    const options = [
      { key: 'cuisines', label: 'Culinárias' },
      { key: 'history', label: 'Histórico' },
    ];
    const layout = (x: number, width: number) => ({
      nativeEvent: { layout: { x, y: 0, width, height: 48 } },
    });
    const { rerender } = render(
      <SegmentedControl options={options} selectedKey="cuisines" onChange={jest.fn()} />,
    );
    act(() => {
      fireEvent(screen.UNSAFE_getByType(ScrollView), 'layout', layout(0, 200));
      fireEvent(screen.getByRole('tab', { name: 'Culinárias' }), 'layout', layout(2, 160));
      fireEvent(screen.getByRole('tab', { name: 'Histórico' }), 'layout', layout(164, 140));
    });
    expect(scrollTo).not.toHaveBeenCalled();

    rerender(<SegmentedControl options={options} selectedKey="history" onChange={jest.fn()} />);

    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ x: 106 }));
    scrollTo.mockRestore();
  });
});

describe('Pill', () => {
  it.each(['offline', 'unlock', 'soon'] as const)(
    '%s shows its label and is not tappable',
    (type) => {
      render(<Pill type={type} label="Status" />);
      expect(screen.getByText('Status')).toBeTruthy();
      expect(screen.queryByRole('button')).toBeNull();
    },
  );
});
