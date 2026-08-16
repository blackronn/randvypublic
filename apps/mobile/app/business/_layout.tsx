import { Stack, router } from 'expo-router';
import { TouchableOpacity } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors } from '@/constants/theme';

/**
 * Bu Stack'te [slug] tek ekran oldugu icin native geri butonu kendiliginden
 * cikmiyor (gidilecek onceki ekran ust Stack'te). Diger ekranlarla ayni
 * gorunum icin geri butonunu basliga elle koyuyoruz.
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

export default function BusinessLayout() {
  return (
    <Stack screenOptions={{ headerShown: true, headerBackTitle: 'Geri', animation: 'slide_from_right', gestureEnabled: true }}>
      {/* Baslik bos: isletme adi zaten fotografin hemen altinda yaziyor. */}
      <Stack.Screen
        name="[slug]"
        options={{ title: '', headerLeft: () => <HeaderBack /> }}
      />
      <Stack.Screen name="[id]/book" options={{ headerShown: false }} />
    </Stack>
  );
}
