import { Stack } from 'expo-router';

export default function AppointmentLayout() {
  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: 'Geri' }}>
      <Stack.Screen name="[id]" options={{ title: 'Randevu' }} />
    </Stack>
  );
}
