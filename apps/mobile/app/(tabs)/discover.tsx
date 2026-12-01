import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useDependencies } from '../../src/app/composition/dependencies-context';
import { DiscoverScreen } from '../../src/features/suggestions/ui/DiscoverScreen';

export default function DiscoverRoute() {
  const { suggestions } = useDependencies();
  const router = useRouter();
  // Tabs stay mounted: on focus, pick up a round invalidated by a Profile change (#86). Same
  // version → same state → no reload, so plain tab switching keeps the cards in place.
  const [roundVersion, setRoundVersion] = useState(() => suggestions.version());
  // Leaving the tab (another tab or a recipe on top) closes the "Desfazer" window (H3).
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setRoundVersion(suggestions.version());
      setFocused(true);
      return () => setFocused(false);
    }, [suggestions]),
  );

  return (
    <DiscoverScreen
      round={suggestions}
      refreshKey={roundVersion}
      focused={focused}
      onOpenRecipe={(dishId) => router.push({ pathname: '/recipe/[dishId]', params: { dishId } })}
      onGoToKitchen={() => router.navigate('/(tabs)/kitchen')}
      onGoToProfile={() => router.navigate('/(tabs)/profile')}
    />
  );
}
