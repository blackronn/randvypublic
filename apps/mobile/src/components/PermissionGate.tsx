import type { ComponentType } from 'react';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import type { PermissionKey } from '@/constants/permissions';
import { LoadingSpinner, PermissionDenied } from '@/components/ui';

export interface PermissionGateOptions {
  /**
   * Ekrani acan yetkiler — EN AZ BIRI yeterli. Bir ekran birden fazla is
   * yapiyorsa (Paketler: sablon/satis/duzeltme) herhangi birine yetkisi olan
   * kisi ekrani gormeli.
   *
   * Kapsam ayrimi olan yerlerde DAR anahtar yazilir: genis yetki dar olani
   * kapsar (bkz. constants/permissions.ts IMPLIES).
   */
  any: PermissionKey[];
  /** Yetkisiz ekranda ust barda gorunecek baslik. */
  title: string;
}

/**
 * EKRAN YETKI KAPISI.
 *
 * Menude gizlenmis bir ekrana geri tusu, derin baglanti veya baska bir
 * ekrandaki kisayolla gelinebilir. Sunucu zaten 403 doner ama kullanicinin
 * gordugu sey bos bir liste ya da anlamsiz bir hata olurdu; sebebi acikca
 * yaziyoruz.
 *
 * Ekran bilesenini SARMALIYOR, icine kosul koymuyoruz: erken donus ekranin
 * kendi hook'larindan once gelmeli, aksi halde yetki cevabi degistiginde
 * React "beklenenden az hook" hatasi verir.
 *
 * GUVENLIK SUNUCUDA. Buradaki kapi yalnizca arayuz nezaketi.
 */
export function withPermission<P extends object>(
  Screen: ComponentType<P>,
  { any, title }: PermissionGateOptions,
) {
  function GuardedScreen(props: P) {
    const perm = useMyPermissions();

    if (perm.isLoading) return <LoadingSpinner fullScreen />;
    if (!perm.hasAny(...any)) return <PermissionDenied title={title} />;

    return <Screen {...props} />;
  }

  GuardedScreen.displayName = `withPermission(${Screen.displayName ?? Screen.name ?? 'Screen'})`;
  return GuardedScreen;
}
