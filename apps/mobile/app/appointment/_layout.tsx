import { Stack } from 'expo-router';

export default function AppointmentLayout() {
  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: 'Geri', animation: 'slide_from_right', gestureEnabled: true }}>
      <Stack.Screen name="[id]" options={{ title: 'Randevu' }} />
    </Stack>
  );
}
