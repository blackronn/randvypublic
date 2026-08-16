import { Stack, router } from 'expo-router';
import { TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors } from '@/constants/theme';

/**
 * [id] bu Stack'in tek ekrani oldugu icin native geri butonu kendiliginden
 * cikmiyor (onceki ekran ust Stack'te kaliyor). Diger ekranlarla ayni gorunum
 * icin geri butonunu basliga elle koyuyoruz.
 */
function HeaderBack() {
  return (
    <TouchableOpacity
      onPress={() => router.back()}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    >
      <Feather name="arrow-left" size={22} color={colors.textPrimary} />
    </TouchableOpacity>
  );
}

export default function AppointmentLayout() {
  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: 'Geri', animation: 'slide_from_right', gestureEnabled: true }}>
      <Stack.Screen
        name="[id]"
        options={{ title: 'Randevu Detayı', headerLeft: () => <HeaderBack /> }}
      />
    </Stack>
  );
}
