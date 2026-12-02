import { useNavigation, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useDependencies } from '../../../src/app/composition/dependencies-context';
import {
  type LeaveAttempt,
  RemindersScreen,
} from '../../../src/features/reminders/ui/RemindersScreen';

export default function RemindersRoute() {
  const { reminders } = useDependencies();
  const router = useRouter();
  const navigation = useNavigation();

  // `beforeRemove` covers the topbar back, the swipe, the Android back button and active-tab
  // `popToTop` alike.
  const subscribeLeave = useCallback(
    (listener: (attempt: LeaveAttempt) => void) =>
      navigation.addListener('beforeRemove', (event) =>
        listener({
          preventDefault: () => event.preventDefault(),
          proceed: () => navigation.dispatch(event.data.action),
        }),
      ),
    [navigation],
  );

  // Switching to another tab leaves the draft in place, but any open discard dialog would look
  // stale upon return.
  const subscribeBlur = useCallback(
    (listener: () => void) => navigation.addListener('blur', listener),
    [navigation],
  );

  return (
    <RemindersScreen
      readSettings={reminders.readSettings}
      save={reminders.save}
      sync={reminders.sync}
      hasPermission={reminders.hasPermission}
      requestPermission={reminders.requestPermission}
      openSettings={reminders.openSettings}
      onBack={() => router.back()}
      subscribeLeave={subscribeLeave}
      subscribeBlur={subscribeBlur}
    />
  );
}
