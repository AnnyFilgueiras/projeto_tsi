import * as Notifications from 'expo-notifications';
import {
  createExpoReminderNotifier,
  REMINDER_CHANNEL_ID,
  REMINDER_OPEN_URL,
} from '../../src/features/reminders/data/notification-adapter';

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(async () => null),
}));

const mocked = jest.mocked(Notifications);

type ResponseListener = (response: Notifications.NotificationResponse) => void;

function response(identifier: string, data: Record<string, unknown>) {
  return {
    notification: { request: { identifier, content: { data } } },
  } as unknown as Notifications.NotificationResponse;
}

function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe('ExpoReminderNotifier (A5, ADR-009)', () => {
  let remove: jest.Mock;
  let tap: ResponseListener;

  beforeEach(() => {
    jest.clearAllMocks();
    remove = jest.fn();
    mocked.addNotificationResponseReceivedListener.mockImplementation((listener) => {
      tap = listener;
      return { remove } as unknown as ReturnType<
        typeof Notifications.addNotificationResponseReceivedListener
      >;
    });
  });

  it('schedules an inexact DATE trigger on the "lembretes" channel that opens the Kitchen tab', async () => {
    const notifier = createExpoReminderNotifier();
    const fireAt = new Date('2026-12-02T12:00:00.000Z');

    await notifier.schedule({ fireAt, title: 'Prato do Plano', body: 'Hoje: Moqueca' });
    await notifier.schedule({ fireAt, title: 'Prato do Plano', body: 'Amanhã: Yakisoba' });

    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith('lembretes', {
      name: 'Lembretes',
      importance: 5,
    });
    expect(mocked.scheduleNotificationAsync).toHaveBeenNthCalledWith(1, {
      content: {
        title: 'Prato do Plano',
        body: 'Hoje: Moqueca',
        data: { url: '/(tabs)/kitchen' },
      },
      trigger: { type: 'date', date: fireAt, channelId: REMINDER_CHANNEL_ID },
    });
  });

  it('shows reminders while the app is in the foreground, silently', async () => {
    createExpoReminderNotifier();

    const handler = mocked.setNotificationHandler.mock.calls[0]?.[0];
    await expect(handler?.handleNotification({} as Notifications.Notification)).resolves.toEqual({
      shouldShowAlert: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });

  it('cancels every scheduled notification of the app', async () => {
    await createExpoReminderNotifier().cancelAll();

    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
  });

  it('reads the permission without prompting', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false } as never);

    await expect(createExpoReminderNotifier().hasPermission()).resolves.toBe(false);
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('creates the channel before prompting, and does not prompt once Android stopped asking', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true } as never);
    mocked.requestPermissionsAsync.mockResolvedValue({ granted: true } as never);
    const notifier = createExpoReminderNotifier();

    await expect(notifier.requestPermission()).resolves.toBe(true);
    expect(mocked.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(
      mocked.requestPermissionsAsync.mock.invocationCallOrder[0]!,
    );

    mocked.requestPermissionsAsync.mockClear();
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
    await expect(notifier.requestPermission()).resolves.toBe(false);
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('opens the route of a tapped reminder once, including the tap that launched the app', async () => {
    const launching = response('n-1', { url: REMINDER_OPEN_URL });
    mocked.getLastNotificationResponseAsync.mockResolvedValue(launching);
    const opened: string[] = [];

    const unsubscribe = createExpoReminderNotifier().onOpened((url) => opened.push(url));
    await flush();
    tap(launching);
    tap(response('n-2', { url: REMINDER_OPEN_URL }));
    tap(response('n-3', {}));

    expect(opened).toEqual([REMINDER_OPEN_URL, REMINDER_OPEN_URL]);

    unsubscribe();
    expect(remove).toHaveBeenCalledTimes(1);
    tap(response('n-4', { url: REMINDER_OPEN_URL }));
    expect(opened).toHaveLength(2);
  });
});
