import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, Text } from 'react-native';
import {
  BottomSheet,
  Button,
  FailClosedNotice,
  ForgottenPot,
  POT_COPY,
  PotStateView,
  ProgressBar,
  announce,
} from '../../../src/shared/ui';
import { forgottenSceneAt } from '../../../src/shared/ui/pot/ForgottenPot';

function mockReduceMotion(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Button size="sm"', () => {
  it('draws 40 dp and keeps a 48 dp touch area with hitSlop (§1.6)', () => {
    render(<Button label="Continuar" size="sm" onPress={jest.fn()} testID="b" />);
    const button = screen.getByTestId('b');
    expect(button.props.hitSlop).toEqual({ top: 4, bottom: 4 });
  });

  it('reads its context label instead of the short visible text', () => {
    const onPress = jest.fn();
    render(<Button label="Continuar" accessibilityLabel="Continuar Pad Thai" onPress={onPress} />);
    fireEvent.press(screen.getByRole('button', { name: 'Continuar Pad Thai' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Continuar')).toBeTruthy();
  });
});

describe('ProgressBar thickness', () => {
  it('defaults to 6 dp and accepts a thicker track', () => {
    const { rerender } = render(<ProgressBar value={0.5} accessibilityLabel="p" />);
    expect(screen.getByRole('progressbar')).toHaveStyle({ height: 6 });
    rerender(<ProgressBar value={0.5} accessibilityLabel="p" thickness={8} />);
    expect(screen.getByRole('progressbar')).toHaveStyle({ height: 8 });
  });
});

describe('FailClosedNotice (A06)', () => {
  it('shows only the fixed fail-closed title', () => {
    render(<FailClosedNotice />);
    expect(screen.getByText('Compatibilidade não confirmada')).toBeTruthy();
  });
});

describe('BottomSheet focus (WCAG 2.4.3)', () => {
  function Harness() {
    const opener = useRef<React.ComponentRef<typeof Pressable>>(null);
    const [open, setOpen] = useState(false);
    return (
      <>
        <Pressable ref={opener} accessibilityRole="button" onPress={() => setOpen(true)}>
          <Text>Selo</Text>
        </Pressable>
        {open ? (
          <BottomSheet
            visible
            title="Verificado"
            onClose={() => setOpen(false)}
            returnFocusTo={opener}
          >
            <Text>Corpo</Text>
          </BottomSheet>
        ) : null}
      </>
    );
  }

  it('moves the reader to the title on open and back to the opener on close', () => {
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => {});
    render(<Harness />);

    fireEvent.press(screen.getByRole('button', { name: 'Selo' }));
    act(() => jest.runOnlyPendingTimers());
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), 'focus');

    const closers = screen.getAllByRole('button', { name: 'Fechar' });
    fireEvent.press(closers[closers.length - 1]!);
    act(() => jest.runOnlyPendingTimers());
    expect(focus).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Corpo')).toBeNull();
  });
});

describe('announce', () => {
  it('speaks through the platform screen reader', () => {
    const spy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    announce('Baixando Onigiri');
    expect(spy).toHaveBeenCalledWith('Baixando Onigiri');
  });
});

describe('ForgottenPot', () => {
  it.each([false, true])('is hidden from screen readers (reduce motion: %s)', async (reduced) => {
    mockReduceMotion(reduced);
    render(<ForgottenPot testID="forgotten" />);
    await settle();
    const pot = screen.getByTestId('forgotten', { includeHiddenElements: true });
    expect(pot.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(pot.props.pointerEvents).toBe('none');
  });

  // Regression (UX-02F review): the silk floated off the handle and ran through the spider.
  it('keeps the silk tied to the spider for the whole scene and ends still', () => {
    const ANCHOR_Y = 30.2;
    const SILK_END_Y = 41;
    const BODY_Y = 42;
    for (let step = 0; step <= 100; step += 1) {
      const { silk, bob } = forgottenSceneAt(step / 100);
      const silkEnd = ANCHOR_Y + (SILK_END_Y - ANCHOR_Y) * silk;
      // The thread reaches the spider's head (body - 1.4) and never passes its body.
      expect(silkEnd).toBeGreaterThanOrEqual(BODY_Y + bob - 1.4);
      expect(silkEnd).toBeLessThanOrEqual(BODY_Y + bob);
    }
    const end = forgottenSceneAt(1);
    expect(end.swing).toBeCloseTo(0);
    expect(end.bob).toBeCloseTo(0);
    expect(end.silk).toBeCloseTo(1);
    expect(forgottenSceneAt(null)).toMatchObject({ swing: 0, bob: 0, silk: 1 });
  });
});

describe('PotStateView', () => {
  it('empty: title is a header and the action runs', async () => {
    mockReduceMotion(true);
    const onAction = jest.fn();
    render(
      <PotStateView
        pot="forgotten"
        title="Nenhum prato ainda"
        message="Aprove pratos em Descobrir."
        actionLabel="Descobrir pratos"
        onAction={onAction}
      />,
    );
    await settle();
    expect(screen.getByRole('header', { name: 'Nenhum prato ainda' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Descobrir pratos' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('failure: the text is one alert, announced as soon as it appears', async () => {
    mockReduceMotion(true);
    render(
      <PotStateView
        pot="burnt"
        alert
        overline={POT_COPY.burntOverline}
        title="Não deu para abrir sua cozinha"
        message="Tente de novo."
        actionLabel="Tentar novamente"
        onAction={jest.fn()}
      />,
    );
    await settle();
    const alert = screen.getByRole('alert', {
      name: 'Não deu para abrir sua cozinha. Tente de novo.',
    });
    expect(alert.props.accessibilityLiveRegion).toBe('assertive');
    expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
  });

  it('shows the busy label while the action runs', async () => {
    mockReduceMotion(true);
    render(
      <PotStateView
        pot="swap"
        title="t"
        message="m"
        actionLabel="Tentar novamente"
        busyLabel="Abrindo…"
        onAction={jest.fn()}
      />,
    );
    await settle();
    expect(screen.getByRole('button', { name: 'Abrindo…' })).toBeDisabled();
  });

  it('offers an optional outlined second action', async () => {
    mockReduceMotion(true);
    const onSecondaryAction = jest.fn();
    render(
      <PotStateView
        pot="forgotten"
        title="Sua coleção começa no primeiro prato avaliado."
        message=""
        actionLabel="Descobrir pratos"
        onAction={jest.fn()}
        secondaryActionLabel="Ir para a Cozinha"
        onSecondaryAction={onSecondaryAction}
      />,
    );
    await settle();
    fireEvent.press(screen.getByRole('button', { name: 'Ir para a Cozinha' }));
    expect(onSecondaryAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
