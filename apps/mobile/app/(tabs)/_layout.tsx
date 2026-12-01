import { type Href, Redirect, Tabs, useRouter } from 'expo-router';
import { type ComponentProps, useEffect, useState, useSyncExternalStore } from 'react';
import { useDependencies } from '../../src/app/composition/dependencies-context';
import { type IconName, LoadingScreen, TabBar } from '../../src/shared/ui';

type TabBarRenderProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TAB_ICONS: Readonly<Record<string, IconName>> = {
  discover: 'tab-discover',
  kitchen: 'tab-kitchen',
  collection: 'tab-collection',
  profile: 'tab-profile',
};

// Adapter from react-navigation's tab bar props to the presentational shared/ui TabBar.
function RouterTabBar({ state, descriptors, navigation, insets }: TabBarRenderProps) {
  const { kitchenNews } = useDependencies();
  const kitchenHasNews = useSyncExternalStore(kitchenNews.subscribe, kitchenNews.hasNews);
  const items = state.routes.map((route, index) => {
    const active = state.index === index;
    return {
      key: route.name,
      label: descriptors[route.key]?.options.title ?? route.name,
      icon: TAB_ICONS[route.name] ?? 'tab-discover',
      active,
      // §1.1 rule 4: a dot (never a number, never red) after "Quero cozinhar" on Discover.
      hasNews: route.name === 'kitchen' && kitchenHasNews,
      onPress: () => {
        const event = navigation.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });
        if (!active && !event.defaultPrevented) navigation.navigate(route.name, route.params);
      },
    };
  });
  return <TabBar items={items} bottomInset={insets.bottom} />;
}

// Four fixed tabs (MVP-01). Onboarding runs once, before the tabs are reachable.
export default function TabsLayout() {
  const { onboarding, reminders, session } = useDependencies();
  const router = useRouter();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const sessionEnded = useSyncExternalStore(session.subscribe, session.ended);

  useEffect(() => {
    let active = true;
    onboarding
      .isCompleted()
      .then((done) => active && setOnboarded(done))
      .catch(() => active && setOnboarded(false));
    return () => {
      active = false;
    };
  }, [onboarding]);

  // Listening only once the tabs exist lets a tap (even the one that launched the app) land on the
  // Kitchen tab instead of racing the onboarding check (ux-onda1b §3).
  useEffect(() => {
    if (!onboarded) return;
    return reminders.onNotificationOpened((url) => router.navigate(url as Href));
  }, [onboarded, reminders, router]);

  // The server ended the account (#168): leave every tab and stacked screen for onboarding.
  // Driven from here, inside the navigator, so it never navigates before the root layout mounts.
  useEffect(() => {
    if (!sessionEnded) return;
    if (router.canDismiss()) router.dismissAll();
    router.replace('/onboarding');
  }, [sessionEnded, router]);

  if (onboarded === null) return <LoadingScreen />;
  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <RouterTabBar {...props} />}>
      <Tabs.Screen name="discover" options={{ title: 'Descobrir' }} />
      <Tabs.Screen name="kitchen" options={{ title: 'Cozinha' }} />
      <Tabs.Screen name="collection" options={{ title: 'Coleção' }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}
