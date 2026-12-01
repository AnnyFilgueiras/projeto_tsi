import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import type {
  ReminderChoice,
  SetRemindersInput,
  SetRemindersResult,
} from '../../src/features/reminders/domain/set-reminders';
import {
  type LeaveAttempt,
  RemindersScreen,
} from '../../src/features/reminders/ui/RemindersScreen';

// The native time picker has no Jest module: a host View keeps its props (onChange, value) so the
// tests answer it like Android's dialog would. Local to this suite: registered globally in the
// setup file it slowed unrelated screen suites enough to make their waitFor calls flaky.
jest.mock('@react-native-community/datetimepicker', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => createElement(View, props),
  };
});

const OFF: ReminderChoice = { active: false, frequency: ['on_day'], time: '09:00' };
const ON: ReminderChoice = { active: true, frequency: ['on_day'], time: '09:00' };
const OFFLINE_RETRY = { operation: { opId: 'op-1' } as never };

/** Fakes for every port; `save` answers in order and `leave()` plays one exit attempt. */
function setup({
  saved = OFF,
  granted = false,
  grantOnAsk = true,
  replies = [] as SetRemindersResult['status'][],
} = {}) {
  let permission = granted;
  const listeners = new Set<(attempt: LeaveAttempt) => void>();
  const props = {
    readSettings: jest.fn(async () => saved),
    save: jest.fn(async (_input: SetRemindersInput): Promise<SetRemindersResult> => {
      const status = replies.shift() ?? 'saved';
      if (status === 'unavailable') return { status, retry: OFFLINE_RETRY };
      return { status } as SetRemindersResult;
    }),
    sync: jest.fn(async () => ({ status: 'scheduled' })),
    hasPermission: jest.fn(async () => permission),
    // `canAskAgain = false` behaves like a denial without a dialog: the adapter returns false.
    requestPermission: jest.fn(async () => {
      if (grantOnAsk) permission = true;
      return permission;
    }),
    openSettings: jest.fn(),
    onBack: jest.fn(),
    subscribeLeave: (listener: (attempt: LeaveAttempt) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const leave = () => {
    const attempt = { preventDefault: jest.fn(), proceed: jest.fn() };
    act(() => listeners.forEach((listener) => listener(attempt)));
    return attempt;
  };
  const grant = () => {
    permission = true;
  };
  return { props, leave, grant };
}

async function renderScreen(options: Parameters<typeof setup>[0] = {}) {
  const fake = setup(options);
  render(<RemindersScreen {...fake.props} />);
  await screen.findByRole('switch', { name: 'Lembrar dos pratos do Plano' });
  await waitFor(() => expect(fake.props.hasPermission).toHaveBeenCalled());
  return fake;
}

const switchRow = () => screen.getByRole('switch', { name: 'Lembrar dos pratos do Plano' });
const saveButton = () => screen.getByTestId('reminders-save');

describe('RemindersScreen (US08, ADR-009; ux-onda1b §2)', () => {
  it('starts off with only the switch and never asks for the permission on opening', async () => {
    const { props } = await renderScreen();

    expect(switchRow()).not.toBeChecked();
    expect(screen.queryByText('Quando avisar')).toBeNull();
    expect(screen.queryByTestId('reminders-save')).toBeNull();
    expect(props.requestPermission).not.toHaveBeenCalled();
  });

  it('asks for the permission when turned on, then saves once and reschedules', async () => {
    const { props } = await renderScreen();

    fireEvent.press(switchRow());

    await screen.findByText('Quando avisar');
    expect(props.requestPermission).toHaveBeenCalledTimes(1);
    expect(switchRow()).toBeChecked();
    expect(screen.queryByTestId('reminders-denied')).toBeNull();
    expect(props.save).not.toHaveBeenCalled();

    fireEvent.press(saveButton());

    await screen.findByText('Lembretes salvos.');
    expect(props.save).toHaveBeenCalledWith({ settings: ON, retry: undefined });
    expect(props.sync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('reminders-save')).toBeNull();
  });

  it('stays on when the permission is denied, shows the warning and still saves active', async () => {
    const { props } = await renderScreen({ grantOnAsk: false });

    fireEvent.press(switchRow());

    await screen.findByText('Os lembretes não vão aparecer como notificação.');
    expect(switchRow()).toBeChecked();
    fireEvent.press(screen.getByRole('button', { name: 'Abrir configurações' }));
    expect(props.openSettings).toHaveBeenCalledTimes(1);

    fireEvent.press(saveButton());

    await screen.findByText('Lembretes salvos.');
    expect(props.save.mock.calls[0]?.[0].settings.active).toBe(true);
  });

  it('shows the denied warning on opening when saved on without permission', async () => {
    await renderScreen({ saved: ON });

    expect(screen.getByTestId('reminders-denied')).toBeTruthy();
  });

  it('checks the permission again on returning to the foreground', async () => {
    let onChange: ((status: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      onChange = handler;
      return { remove: jest.fn() } as never;
    });
    const { grant } = await renderScreen({ saved: ON });
    expect(screen.getByTestId('reminders-denied')).toBeTruthy();

    grant();
    await act(async () => onChange?.('active'));

    await waitFor(() => expect(screen.queryByTestId('reminders-denied')).toBeNull());
  });

  it('keeps everything as it was offline and retries the same operation', async () => {
    const { props } = await renderScreen({ saved: ON, granted: true, replies: ['unavailable'] });

    fireEvent.press(screen.getByRole('checkbox', { name: 'Na véspera' }));
    fireEvent.press(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/PANELA QUEIMADA/);
    expect(screen.getByText('Sem conexão. Nada foi alterado.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
    expect(props.sync).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Na véspera' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Na véspera' })).toBeEnabled();

    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    await screen.findByText('Lembretes salvos.');
    expect(props.save).toHaveBeenLastCalledWith({
      settings: { ...ON, frequency: ['on_day', 'day_before'] },
      retry: OFFLINE_RETRY,
    });
    expect(props.sync).toHaveBeenCalledTimes(1);
  });

  it('saves active: false when turned off and says so', async () => {
    const { props } = await renderScreen({ saved: ON, granted: true });

    fireEvent.press(switchRow());
    expect(screen.queryByText('Quando avisar')).toBeNull();
    fireEvent.press(saveButton());

    await screen.findByText('Lembretes desligados.');
    expect(props.save).toHaveBeenCalledWith({ settings: OFF, retry: undefined });
    expect(props.requestPermission).not.toHaveBeenCalled();
    expect(props.sync).toHaveBeenCalledTimes(1);
  });

  it('locks the last checked moment with a hint and keeps the moments nearest first', async () => {
    const { props } = await renderScreen({ saved: ON, granted: true });

    const onDay = screen.getByRole('checkbox', { name: 'No dia' });
    expect(onDay).toBeChecked();
    expect(onDay).toBeDisabled();
    expect(onDay.props.accessibilityHint).toBe('Marque outro antes de desmarcar este');

    fireEvent.press(screen.getByRole('checkbox', { name: '2 dias antes' }));
    fireEvent.press(screen.getByRole('checkbox', { name: 'Na véspera' }));
    fireEvent.press(screen.getByRole('checkbox', { name: 'No dia' }));
    fireEvent.press(saveButton());

    await screen.findByText('Lembretes salvos.');
    expect(props.save.mock.calls[0]?.[0].settings.frequency).toEqual([
      'day_before',
      'two_days_before',
    ]);
  });

  it('puts the time picked in the native picker into the same save', async () => {
    const { props } = await renderScreen({ saved: ON, granted: true });

    fireEvent.press(screen.getByRole('button', { name: 'Horário, 09:00' }));
    const picker = screen.getByTestId('reminders-time-picker');
    expect(picker.props).toMatchObject({ mode: 'time', is24Hour: true });
    act(() => picker.props.onChange({ type: 'set' }, new Date(2026, 11, 1, 7, 30)));

    expect(screen.queryByTestId('reminders-time-picker')).toBeNull();
    expect(screen.getByRole('button', { name: 'Horário, 07:30' })).toBeTruthy();
    fireEvent.press(saveButton());

    await screen.findByText('Lembretes salvos.');
    expect(props.save.mock.calls[0]?.[0].settings.time).toBe('07:30');
  });

  it('changes nothing when the time picker is dismissed', async () => {
    await renderScreen({ saved: ON, granted: true });

    fireEvent.press(screen.getByRole('button', { name: 'Horário, 09:00' }));
    act(() =>
      screen.getByTestId('reminders-time-picker').props.onChange({ type: 'dismissed' }, undefined),
    );

    expect(screen.getByRole('button', { name: 'Horário, 09:00' })).toBeTruthy();
    expect(screen.queryByTestId('reminders-save')).toBeNull();
  });

  it('leaves right away without changes', async () => {
    const { leave } = await renderScreen();

    expect(leave().preventDefault).not.toHaveBeenCalled();
  });

  it('asks "Descartar alterações?" before leaving with a change', async () => {
    const { leave } = await renderScreen();
    fireEvent.press(switchRow());
    await screen.findByText('Quando avisar');

    const attempt = leave();

    expect(attempt.preventDefault).toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Descartar alterações?' })).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(screen.queryByText('Descartar alterações?')).toBeNull();
    expect(attempt.proceed).not.toHaveBeenCalled();
    expect(switchRow()).toBeChecked();

    const again = leave();
    fireEvent.press(screen.getByRole('button', { name: 'Descartar' }));
    expect(again.proceed).toHaveBeenCalledTimes(1);
  });

  it('treats Android back on the open dialog as "Continuar editando"', async () => {
    const { leave } = await renderScreen();
    fireEvent.press(switchRow());
    await screen.findByText('Quando avisar');
    leave();

    const back = leave();

    expect(back.preventDefault).toHaveBeenCalled();
    expect(screen.queryByText('Descartar alterações?')).toBeNull();
  });
});
