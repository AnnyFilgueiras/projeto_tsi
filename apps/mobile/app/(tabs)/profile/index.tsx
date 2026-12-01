import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useDependencies } from '../../../src/app/composition/dependencies-context';
import { ProfileScreen } from '../../../src/features/profile/ui/ProfileScreen';

export default function ProfileRoute() {
  const { profile, reminders } = useDependencies();
  const router = useRouter();
  const [reminderSummary, setReminderSummary] = useState<string | null>(null);

  // Re-read on every focus: coming back from Reminders shows what was just saved.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      reminders
        .readSummary()
        .then((summary) => active && setReminderSummary(summary))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [reminders]),
  );

  return (
    <ProfileScreen
      readProfile={profile.readProfile}
      listCuisines={profile.listCuisines}
      registerRestrictions={profile.registerRestrictions}
      revokeRestriction={profile.revokeRestriction}
      savePreferences={profile.savePreferences}
      reminderSummary={reminderSummary}
      onOpenReminders={() => router.push('/profile/reminders')}
    />
  );
}
