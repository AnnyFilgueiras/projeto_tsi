import { useRouter } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { useDependencies } from '../src/app/composition/dependencies-context';
import { OnboardingFlow } from '../src/features/profile/ui/onboarding/OnboardingFlow';

export default function OnboardingRoute() {
  const { onboarding, profile, session } = useDependencies();
  const router = useRouter();
  const sessionEnded = useSyncExternalStore(session.subscribe, session.ended);

  return (
    <OnboardingFlow
      prepareAccount={profile.prepareAccount}
      registerRestrictions={profile.registerRestrictions}
      listCuisines={profile.listCuisines}
      saveCulinaryPreferences={profile.saveCulinaryPreferences}
      sessionEnded={sessionEnded}
      onFinish={async () => {
        await onboarding.markCompleted(new Date());
        session.acknowledge();
        // replace: going back must not reopen onboarding.
        router.replace('/(tabs)/discover');
      }}
    />
  );
}
