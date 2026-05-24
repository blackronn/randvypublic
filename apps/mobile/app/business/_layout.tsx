import { Stack } from 'expo-router';

export default function BusinessLayout() {
  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: 'Geri' }}>
      <Stack.Screen name="[slug]" options={{ title: 'İşletme' }} />
      <Stack.Screen name="[id]/book" options={{ headerShown: false }} />
    </Stack>
  );
}
