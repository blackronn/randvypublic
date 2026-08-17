import { router, type Href } from 'expo-router';

/**
 * Yigin bosken de calisan geri donus.
 *
 * `router.back()` gecmis bosken "GO_BACK was not handled" uyarisi verir ve
 * dugme hicbir sey yapmaz. Gecmis en cok su yolda bos kalir: cikis yapinca
 * kullanici giris ekranina `replace` ile atilir — replace yigini temizler,
 * ekranda geri oku gorunur ama arkasinda donulecek ekran yoktur.
 *
 * Varsayilan dusus karsilama ekrani: auth grubunun dogal koku orasi.
 * Farkli bir baglamdan cagiran (or. panel ici bir ekran) kendi dususunu
 * verebilir.
 */
export function goBackSafely(fallback: Href = '/(auth)/welcome'): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback);
}
