import { Stack } from 'expo-router';

// Profile stack (ux-onda1b §2.1): Reminders opens over the Profile inside (tabs), so the tab bar
// stays with Perfil active.
export default function ProfileLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="reminders" />
    </Stack>
  );
}
