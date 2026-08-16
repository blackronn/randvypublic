import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Bugün ekranındaki başlık gradyanının üst tonu. Aynı renk kullanıldığı için
 * çubuk o ekranda başlıkla dikişsiz birleşir, diğer ekranlarda marka şeridi olur.
 */
const STATUS_BAR_GREEN = '#0a6b49';

/**
 * Durum çubuğu (saat / hücresel / pil) zemini.
 *
 * Android'de edge-to-edge zorunlu olduğu için `StatusBar`'ın arka plan rengi
 * artık ayarlanamıyor; çubuğun arkasını uygulama kendisi boyamak zorunda.
 * Boyanmadığında çubuk ekranın kendi zeminini gösteriyordu: beyaz ekranlarda
 * açık renk ikonlar beyaz üstüne beyaz düşüp görünmez oluyordu.
 *
 * Bu bileşen kökte bir kez render edilir; üst güvenli alan kadar yüksekliğe
 * sahip koyu yeşil bir şerit çizer ve ikonları daima açık renge sabitler.
 * Tek yerden yönetildiği için ekranların ayrı ayrı `StatusBar` bildirmesine
 * gerek kalmaz — çakışan bildirimler bu hatanın kaynağıydı.
 */
export function StatusBarBackdrop() {
  const insets = useSafeAreaInsets();

  return (
    <>
      <StatusBar style="light" />
      <View
        pointerEvents="none"
        style={[styles.backdrop, { height: insets.top }]}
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
    backgroundColor: STATUS_BAR_GREEN,
    zIndex: 100,
  },
});
