import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView, StyleSheet } from 'react-native';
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

  it('slides the thumb with transforms only, from the old segment to the tapped one', () => {
    jest.useFakeTimers();
    const options = [
      { key: 'cooking', label: 'Em preparo' },
      { key: 'candidates', label: 'Candidatas' },
    ];
    const layout = (x: number, width: number) => ({
      nativeEvent: { layout: { x, y: 0, width, height: 48 } },
    });
    const thumb = () => {
      const style = StyleSheet.flatten(screen.getByTestId('segment-thumb').props.style);
      const [shift, scale] = style.transform as [{ translateX: number }, { scaleX: number }];
      return { width: style.width, left: shift.translateX, scale: scale.scaleX };
    };
    const { rerender } = render(
      <SegmentedControl options={options} selectedKey="candidates" onChange={jest.fn()} />,
    );
    act(() => {
      fireEvent(screen.getByRole('tab', { name: 'Em preparo' }), 'layout', layout(2, 100));
      fireEvent(screen.getByRole('tab', { name: 'Candidatas' }), 'layout', layout(104, 200));
    });
    expect(thumb()).toEqual({ width: 200, left: 104, scale: 1 });

    rerender(<SegmentedControl options={options} selectedKey="cooking" onChange={jest.fn()} />);
    // First frame: still drawn over "Candidatas" (scaleX grows from the centre, so it is shifted by 50).
    expect(thumb()).toEqual({ width: 100, left: 154, scale: 2 });

    act(() => jest.runAllTimers());
    expect(thumb()).toEqual({ width: 100, left: 2, scale: 1 });
    jest.useRealTimers();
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
