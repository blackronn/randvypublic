import { Stack } from 'expo-router';

/**
 * Native baslik kapali: sabit bir baslik cubugu icerigin uzerinde durup
 * kaydirirken musteri bilgilerini ortuyordu. Baslik ve geri butonu ekranin
 * kendi kaydirilabilir icerigine tasindi, boylece sayfayla birlikte kayiyor.
 */
export default function AppointmentLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
      }}
    >
      <Stack.Screen name="[id]" />
    </Stack>
  );
}
