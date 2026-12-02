import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { AccessibilityInfo, Modal, Pressable, Text, type View } from 'react-native';
import {
  ActionSheet,
  Button,
  ConfirmDialog,
  MOTION_DURATION_MS,
  POT_COPY,
  SheetErrorNote,
} from '../../../src/shared/ui';

/** Props of the host node passed to the last `AccessibilityInfo.sendAccessibilityEvent` call. */
function lastFocusedProps(spy: jest.SpyInstance) {
  const node = spy.mock.calls.at(-1)?.[0] as { props?: Record<string, unknown> } | undefined;
  return node?.props;
}

/** Flushes the async `isReduceMotionEnabled` promise inside `act` to avoid state-update warnings. */
async function flushMotionCheck() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('ActionSheet', () => {
  let focus: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    focus.mockClear();
  });

  afterEach(() => {
    cleanup();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('focuses the title after MOTION_DURATION_MS on open and returns focus to returnFocusTo on close', async () => {
    const openerRef = createRef<View>();

    const { rerender } = render(
      <>
        <Pressable ref={openerRef} accessibilityLabel="Abrir folha" />
        <ActionSheet
          visible
          title="Remover Amendoim?"
          onRequestClose={jest.fn()}
          returnFocusTo={openerRef}
          actions={<Button label="Cancelar" onPress={jest.fn()} />}
          testID="action-sheet"
        >
          <Text>Corpo</Text>
        </ActionSheet>
      </>,
    );
    await flushMotionCheck();

    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS - 1);
    });
    expect(focus).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(lastFocusedProps(focus)?.children).toBe('Remover Amendoim?');
    expect(lastFocusedProps(focus)?.accessibilityRole).toBe('header');

    rerender(
      <>
        <Pressable ref={openerRef} accessibilityLabel="Abrir folha" />
        <ActionSheet
          visible={false}
          title="Remover Amendoim?"
          onRequestClose={jest.fn()}
          returnFocusTo={openerRef}
          actions={<Button label="Cancelar" onPress={jest.fn()} />}
          testID="action-sheet"
        >
          <Text>Corpo</Text>
        </ActionSheet>
      </>,
    );

    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS);
    });
    expect(lastFocusedProps(focus)?.accessibilityLabel).toBe('Abrir folha');
  });

  it('does not bounce focus when returnFocusTo changes while the sheet is open', async () => {
    const firstRef = createRef<View>();
    const secondRef = createRef<View>();

    const { rerender } = render(
      <>
        <Pressable ref={firstRef} accessibilityLabel="Botão A" />
        <Pressable ref={secondRef} accessibilityLabel="Botão B" />
        <ActionSheet
          visible
          title="Cozinhas"
          onRequestClose={jest.fn()}
          returnFocusTo={firstRef}
          actions={<Button label="Fechar" onPress={jest.fn()} />}
        />
      </>,
    );
    await flushMotionCheck();

    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS);
    });
    expect(focus).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <Pressable ref={firstRef} accessibilityLabel="Botão A" />
        <Pressable ref={secondRef} accessibilityLabel="Botão B" />
        <ActionSheet
          visible
          title="Cozinhas"
          onRequestClose={jest.fn()}
          returnFocusTo={secondRef}
          actions={<Button label="Fechar" onPress={jest.fn()} />}
        />
      </>,
    );

    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS);
    });
    expect(focus).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <Pressable ref={firstRef} accessibilityLabel="Botão A" />
        <Pressable ref={secondRef} accessibilityLabel="Botão B" />
        <ActionSheet
          visible={false}
          title="Cozinhas"
          onRequestClose={jest.fn()}
          returnFocusTo={secondRef}
          actions={<Button label="Fechar" onPress={jest.fn()} />}
        />
      </>,
    );

    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS);
    });
    expect(lastFocusedProps(focus)?.accessibilityLabel).toBe('Botão B');
  });

  it('calls onRequestClose on Android back and on backdrop press', async () => {
    const onRequestClose = jest.fn();
    render(
      <ActionSheet
        visible
        title="Adicionar restrição"
        onRequestClose={onRequestClose}
        actions={<Button label="Cancelar" onPress={jest.fn()} />}
      />,
    );
    await flushMotionCheck();

    const modal = screen.UNSAFE_getByType(Modal);
    fireEvent(modal, 'requestClose');
    expect(onRequestClose).toHaveBeenCalledTimes(1);

    // The backdrop sits outside the `accessibilityViewIsModal` sheet container.
    fireEvent.press(screen.getByLabelText('Fechar', { includeHiddenElements: true }));
    expect(onRequestClose).toHaveBeenCalledTimes(2);
  });

  it('renders errorMessage as an alert with the burnt pot overline', async () => {
    const { rerender } = render(
      <ActionSheet
        visible
        title="Salvar"
        onRequestClose={jest.fn()}
        errorMessage="Sem conexão. Nada foi alterado."
        actions={<Button label="Tentar novamente" onPress={jest.fn()} />}
      />,
    );
    await flushMotionCheck();

    const alert = screen.getByRole('alert');
    expect(alert.props.accessibilityLabel).toBe('Sem conexão. Nada foi alterado.');
    expect(screen.getByText(POT_COPY.burntOverline)).toBeTruthy();
    expect(screen.getByText('Sem conexão. Nada foi alterado.')).toBeTruthy();

    rerender(
      <ActionSheet
        visible
        title="Salvar"
        onRequestClose={jest.fn()}
        errorMessage={null}
        actions={<Button label="Salvar" onPress={jest.fn()} />}
      />,
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('hides the sheet content while an overlay is shown and restores focus to the title when it closes', async () => {
    const onDismiss = jest.fn();

    const { rerender } = render(
      <ActionSheet
        visible
        title="Cozinhas preferidas"
        onRequestClose={jest.fn()}
        testID="cuisines-sheet"
        overlay={
          <ConfirmDialog title="Descartar alterações?" onDismiss={onDismiss}>
            <Button label="Continuar editando" onPress={onDismiss} />
          </ConfirmDialog>
        }
        actions={<Button label="Salvar" onPress={jest.fn()} />}
      >
        <Text>Lista</Text>
      </ActionSheet>,
    );
    await flushMotionCheck();

    const sheet = screen.getByTestId('cuisines-sheet', { includeHiddenElements: true });
    expect(sheet.props.accessibilityViewIsModal).toBe(false);
    expect(sheet.props.accessibilityElementsHidden).toBe(true);
    expect(sheet.props.importantForAccessibility).toBe('no-hide-descendants');

    const backdrop = screen.getByLabelText('Fechar', { includeHiddenElements: true });
    expect(backdrop.props.accessibilityElementsHidden).toBe(true);
    expect(backdrop.props.importantForAccessibility).toBe('no-hide-descendants');

    // Overlay closes while the sheet stays open: focus must return to the sheet title.
    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS);
    });
    focus.mockClear();

    rerender(
      <ActionSheet
        visible
        title="Cozinhas preferidas"
        onRequestClose={jest.fn()}
        testID="cuisines-sheet"
        overlay={null}
        actions={<Button label="Salvar" onPress={jest.fn()} />}
      >
        <Text>Lista</Text>
      </ActionSheet>,
    );

    act(() => {
      jest.advanceTimersByTime(MOTION_DURATION_MS);
    });
    expect(lastFocusedProps(focus)?.children).toBe('Cozinhas preferidas');
    expect(lastFocusedProps(focus)?.accessibilityRole).toBe('header');

    const visibleSheet = screen.getByTestId('cuisines-sheet');
    expect(visibleSheet.props.accessibilityViewIsModal).toBe(true);
    expect(visibleSheet.props.accessibilityElementsHidden).toBe(false);
    expect(visibleSheet.props.importantForAccessibility).toBe('auto');
  });

  it('supports a custom testID on SheetErrorNote', async () => {
    render(<SheetErrorNote message="Erro ao salvar." testID="custom-error" />);
    await flushMotionCheck();
    expect(screen.getByTestId('custom-error')).toBeTruthy();
  });
});
