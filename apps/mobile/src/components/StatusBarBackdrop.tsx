import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCurrentStatusBarAppearance } from '@/stores/status-bar.store';

/**
 * Durum çubuğu (saat / hücresel / pil) zemini — tek yetkili kaynak.
 *
 * Android'de edge-to-edge zorunlu olduğu için `StatusBar`'ın arka plan rengi
 * ayarlanamıyor; çubuğun arkasını uygulama kendisi boyamak zorunda. Hiç
 * boyanmadığında çubuk ekranın kendi zeminini gösteriyor ve ikonlar okunmaz
 * hale gelebiliyor.
 *
 * Zemin ve ikon rengi artık SABİT DEĞİL, ekranın üstüne göre değişir
 * (`status-bar.store`):
 *  • Varsayılan — beyaz zemin, koyu ikon. Uygulamanın neredeyse tamamı açık
 *    zeminli olduğu için ekranların çoğu hiçbir şey bildirmez.
 *  • Üstü koyu olan ekran — kendi rengini bildirir ve ikonlar açık renge döner
 *    (ör. Bugün panosunun yeşil gradyanı: şerit de aynı yeşile boyanır, çubuk
 *    başlığın devamı gibi görünür).
 *
 * İkisi her zaman birlikte gelir; "beyaz zemin + beyaz ikon" gibi okunmaz bir
 * kombinasyon kurulamaz. Ekranlar doğrudan `<StatusBar>` RENDER ETMEZ: o kurguda
 * hangi bildirimin kazandığı ekran sırasına göre değişiyordu, bildirimler
 * `useStatusBarAppearance` ile id'li bir yığına yazılır.
 *
 * Renkli başlığı olan ekranlar içeriğini zaten `insets.top` kadar aşağıdan
 * başlatıyor; başlığın çubuğa denk gelen üst kısmı bu şeridin arkasında kalır,
 * içerik yerinden oynamaz.
 */
export function StatusBarBackdrop() {
  const insets = useSafeAreaInsets();
  const { background, style } = useCurrentStatusBarAppearance();

  return (
    <>
      <StatusBar style={style} />
      <View
        pointerEvents="none"
        style={[styles.backdrop, { height: insets.top, backgroundColor: background }]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
  },
});
