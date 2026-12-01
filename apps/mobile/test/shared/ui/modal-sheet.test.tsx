import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Button, ModalSheet } from '../../../src/shared/ui';

describe('ModalSheet', () => {
  it('renders overline, title, body and optional footer without a fixed close button', () => {
    const onClose = jest.fn();
    const onPrimary = jest.fn();
    render(
      <ModalSheet
        visible
        onClose={onClose}
        overline="Hoje"
        title="Segunda, 30 de novembro"
        footer={<Button label="Adicionar prato" onPress={onPrimary} />}
      >
        <Text>Pad Thai</Text>
      </ModalSheet>,
    );

    expect(screen.getByText('Hoje')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Segunda, 30 de novembro' })).toBeTruthy();
    expect(screen.getByText('Pad Thai')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Adicionar prato' }));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByLabelText('Fechar', { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the back button when onBack is provided and updates title on view change', () => {
    const onBack = jest.fn();
    const { rerender } = render(
      <ModalSheet
        visible
        onClose={jest.fn()}
        onBack={onBack}
        focusKey="add"
        title="Adicionar prato"
      >
        <Text>Lista</Text>
      </ModalSheet>,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(onBack).toHaveBeenCalledTimes(1);

    rerender(
      <ModalSheet visible onClose={jest.fn()} focusKey="day" title="Quarta, 2 de dezembro">
        <Text>Itens</Text>
      </ModalSheet>,
    );

    expect(screen.getByRole('header', { name: 'Quarta, 2 de dezembro' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });
});
