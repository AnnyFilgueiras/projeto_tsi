// A5: the only file allowed to import expo-notifications (enforced by eslint.config.mjs).
import * as Notifications from 'expo-notifications';
import type { ReminderNotifier } from '../domain/sync-reminders';

export const REMINDER_CHANNEL_ID = 'lembretes';
/** Tapping a reminder opens the Kitchen tab, where today is highlighted in the Plan (ux-onda1b §3). */
export const REMINDER_OPEN_URL = '/(tabs)/kitchen';

export interface ExpoReminderNotifier extends ReminderNotifier {
  /** Shows the system prompt when Android still allows it; resolves to whether it is granted. */
  requestPermission(): Promise<boolean>;
  /**
   * Calls `listener` with the route to open when the user taps a reminder, including the one that
   * launched the app from a cold start. Returns the unsubscribe function.
   */
  onOpened(listener: (url: string) => void): () => void;
}

export function createExpoReminderNotifier(): ExpoReminderNotifier {
  // Also show reminders while the app is in the foreground; Android hides them otherwise.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });

  let channelReady: Promise<unknown> | null = null;
  // getLastNotificationResponseAsync keeps returning the tap that launched the app, and it can also
  // reach the live listener; remembering it across subscriptions handles each tap once.
  let lastHandled: string | null = null;
  // Android 13+ only shows the permission prompt once a channel exists, so every entry point that
  // can reach the system creates it first. Default importance, no custom sound (ADR-009 §5).
  const ensureChannel = (): Promise<unknown> => {
    channelReady ??= Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: 'Lembretes',
      importance: Notifications.AndroidImportance.DEFAULT,
    }).catch((error: unknown) => {
      channelReady = null;
      throw error;
    });
    return channelReady;
  };

  return {
    async hasPermission() {
      return (await Notifications.getPermissionsAsync()).granted;
    },

    async requestPermission() {
      await ensureChannel();
      const current = await Notifications.getPermissionsAsync();
      if (current.granted || !current.canAskAgain) return current.granted;
      return (await Notifications.requestPermissionsAsync()).granted;
    },

    async cancelAll() {
      await Notifications.cancelAllScheduledNotificationsAsync();
    },

    async schedule({ fireAt, title, body }) {
      await ensureChannel();
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { url: REMINDER_OPEN_URL } },
        // Inexact DATE trigger: no SCHEDULE_EXACT_ALARM permission (ADR-009 §5).
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: fireAt,
          channelId: REMINDER_CHANNEL_ID,
        },
      });
    },

    onOpened(listener) {
      let active = true;
      const handle = (response: Notifications.NotificationResponse | null): void => {
        if (!active || !response) return;
        const id = response.notification.request.identifier;
        if (id === lastHandled) return;
        const url: unknown = response.notification.request.content.data?.url;
        if (typeof url !== 'string') return;
        lastHandled = id;
        listener(url);
      };

      const subscription = Notifications.addNotificationResponseReceivedListener(handle);
      Notifications.getLastNotificationResponseAsync()
        .then(handle)
        .catch(() => undefined);
      return () => {
        active = false;
        subscription.remove();
      };
    },
  };
}
