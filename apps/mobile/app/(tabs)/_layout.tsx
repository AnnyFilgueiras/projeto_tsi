import { type Href, Redirect, Tabs, useNavigationContainerRef, useRouter } from 'expo-router';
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
        // Active tab with a nested stack pops synchronously to root (UX-06): emitting `tabPress`
        // here would also trigger expo-router's fork to queue an uncancelled `requestAnimationFrame`
        // `popToTop`, causing a double dispatch against `beforeRemove` discard guards.
        const nested = route.state;
        if (
          active &&
          nested?.type === 'stack' &&
          typeof nested.key === 'string' &&
          (nested.index ?? 0) > 0
        ) {
          navigation.dispatch({ type: 'POP_TO_TOP', target: nested.key });
          return;
        }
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
  const navigation = useNavigationContainerRef();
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

  // The server ended the account (#168): onboarding becomes the only screen, so back never returns
  // to the old account. A root reset, because `dismissAll` only pops the innermost stack and left
  // the tabs under a nested recipe → rating stack. Driven from inside the navigator, so it never
  // runs before the root layout mounts.
  useEffect(() => {
    if (!sessionEnded) return;
    navigation.reset({ index: 0, routes: [{ name: 'onboarding' }] });
  }, [sessionEnded, navigation]);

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
