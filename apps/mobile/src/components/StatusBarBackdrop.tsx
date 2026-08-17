import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Durum çubuğu zemini. Uygulamanın genel zemini de beyaz olduğu için
 *  çubuk ayrı bir şerit gibi durmaz, ekranın devamı gibi görünür. */
const STATUS_BAR_BACKGROUND = '#FFFFFF';

/**
 * Durum çubuğu (saat / hücresel / pil) zemini.
 *
 * Android'de edge-to-edge zorunlu olduğu için `StatusBar`'ın arka plan rengi
 * ayarlanamıyor; çubuğun arkasını uygulama kendisi boyamak zorunda. Hiç
 * boyanmadığında çubuk ekranın kendi zeminini gösteriyor ve ikonlar okunmaz
 * hale gelebiliyor.
 *
 * ZEMİN BEYAZ, İKONLAR KOYU. Önceden zemin koyu yeşildi ve ikonlar açık
 * renge sabitlenmişti; çubuk marka şeridi gibi duruyordu. Artık beyaz, bu
 * yüzden `style="dark"` ŞART: açık renk ikonlar beyaz üstünde görünmez olur
 * ve kullanıcı saati, pili, çekim gücünü göremez.
 *
 * Bu bileşen kökte BİR KEZ render edilir ve tek yetkili kaynaktır. Ekranların
 * ayrı ayrı `StatusBar` bildirmesi, hangi bildirimin kazandığı ekran sırasına
 * göre değiştiği için kararsız davranış üretiyordu.
 *
 * Renkli başlığı olan ekranlar (ör. Bugün panosunun yeşil gradyanı) içeriğini
 * zaten `insets.top` kadar aşağıdan başlatıyor; gradyanın çubuğa denk gelen
 * üst kısmı bu beyaz şeridin arkasında kalır, içerik yerinden oynamaz.
 */
export function StatusBarBackdrop() {
  const insets = useSafeAreaInsets();

  return (
    <>
      <StatusBar style="dark" />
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
    backgroundColor: STATUS_BAR_BACKGROUND,
    zIndex: 100,
  },
});
