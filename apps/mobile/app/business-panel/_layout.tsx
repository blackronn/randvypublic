/**
 * business-panel layout — Stack tabanlı.
 *
 * Ana ekran (/business-panel) PagerView'lı master sayfa (index.tsx).
 * Diğer ekranlar (staff, services, settings, vs.) Stack route'u olarak push edilir.
 */
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Stack } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { colors, fontSize, fontWeight } from '@/constants/theme';
import { LoadingSpinner } from '@/components/ui';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { getApiBaseUrl } from '@/utils/api-config';

export default function BusinessPanelLayout() {
  const { canAccessPanel, isLoading, isError, refetch } = useOwnedBusiness();

  if (isLoading) return <LoadingSpinner fullScreen message="Yükleniyor..." />;

  if (isError || (!isLoading && !canAccessPanel)) {
    const apiUrl = getApiBaseUrl();
    return (
      <View style={err.container}>
        <Feather name={isError ? 'wifi-off' : 'briefcase'} size={48} color={colors.textTertiary} />
        <Text style={err.title}>{isError ? 'Sunucuya Bağlanılamadı' : 'İşletme Bulunamadı'}</Text>
        {isError && (
          <>
            <Text style={err.hint}>
              Telefonun aynı Wi-Fi'de olduğundan emin ol{'\n'}
              ve API'nin çalıştığını kontrol et.
            </Text>
            <Text style={err.url}>{apiUrl}</Text>
            <TouchableOpacity style={err.btn} onPress={() => void refetch()}>
              <Text style={err.btnText}>Yeniden Dene</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  // Ana panel (PagerView) header'sız + push edilen ekranlar slide_from_right
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="profile-help" options={{ headerShown: false }} />
    </Stack>
  );
}

const err = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.textPrimary, textAlign: 'center' },
  hint: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  url: { fontSize: fontSize.xs, color: colors.textTertiary, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }), marginTop: 4 },
  btn: { marginTop: 8, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: colors.primary, borderRadius: 12 },
  btnText: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.white },
});
