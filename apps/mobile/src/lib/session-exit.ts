import { router } from 'expo-router';

/**
 * OTURUM KAPANDIKTAN SONRA GEZINME YIGININI TEMIZLER.
 *
 * SORUN: cikis noktalarinin hepsi `router.replace(...)` kullaniyordu.
 * `replace` yalnizca USTTEKI ekrani degistirir, altindaki gecmisi SILMEZ.
 * Panelde gezinip cikis yapan kullanici geri tusuna basinca yigindaki eski
 * ekranlara donuyordu: ya kok korumanin aninda geri firlattigi bir yanip
 * sonme, ya da (misafire acik bir ekransa) isletme sahibinin hic gormemesi
 * gereken musteri tarafi.
 *
 * KOK KORUMA (app/_layout.tsx) TEK BASINA YETMEZ: o yalnizca "su an hangi
 * ekrandasin" sorusuna bakip yonlendirir, geride birikmis gecmisi bilmez.
 * Geri tusu once yigindan bir ekran acar, koruma ancak ondan sonra devreye
 * girer — kullanici arada o ekrani gorur.
 *
 * COZUM: hedefe gitmeden ONCE yigini dibe kadar bosalt. `canDismiss()`
 * kontrolu sart: kapatilacak ekran yokken `dismissAll()` cagirmak
 * "GO_BACK was not handled by any navigator" uyarisini uretiyor.
 */
export function resetToAfterLogout(href: '/(auth)/login' | '/(tabs)'): void {
  if (router.canDismiss()) {
    router.dismissAll();
  }
  router.replace(href);
}
