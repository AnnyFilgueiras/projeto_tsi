import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, StyleSheet } from 'react-native';
import { createMobileDependencies } from '../src/app/composition';
import { DependenciesProvider } from '../src/app/composition/dependencies-context';
import { colors, spacing } from '../src/shared/theme';
import { EmptyState, useAppFonts } from '../src/shared/ui';
import { LoadingScreen } from '../src/shared/ui/LoadingScreen';

const create = () => createMobileDependencies();

export default function RootLayout() {
  // Starts on mount, so Nunito loads alongside the database behind the same loading screen.
  const fontsReady = useAppFonts();
  return (
    <>
      {/* Cream like every screen's background, dark icons for contrast (Android draws it).
          Opaque: expo-status-bar defaults to translucent, which draws the screens under the bar
          and the RN SafeAreaView does not pad for it on Android. */}
      <StatusBar style="dark" backgroundColor={colors.background} translucent={false} />
      <DependenciesProvider
        create={create}
        loading={<LoadingScreen />}
        renderError={(_error, retry) => (
          // No error detail on screen: it could echo local data, and the user can only retry.
          <SafeAreaView style={styles.error}>
            <EmptyState
              icon="alert-circle"
              title="Não foi possível abrir o Panelada"
              message="Tente de novo."
              actionLabel="Tentar novamente"
              onAction={retry}
            />
          </SafeAreaView>
        )}
      >
        {fontsReady ? <Stack screenOptions={{ headerShown: false }} /> : <LoadingScreen />}
      </DependenciesProvider>
    </>
  );
}

const styles = StyleSheet.create({
  error: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
});
