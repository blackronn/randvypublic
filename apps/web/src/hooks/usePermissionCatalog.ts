'use client';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { ALL_PERMISSIONS, OWNER_LOCKED_PERMISSIONS } from '@/lib/permissions';

export interface PermissionCatalogItem {
  key: string;
  label: string;
  description: string;
}

export interface PermissionCatalogGroup {
  group: string;
  permissions: PermissionCatalogItem[];
}

export interface PermissionCatalog {
  groups: PermissionCatalogGroup[];
  /** Yeni personelin varsayilan yetkileri. */
  defaults: string[];
  /**
   * Isletme sahibinin KENDINDEN kaldiramayacagi anahtarlar. Yetki ekrani
   * bunlari sahibin ekraninda isaretli ve devre disi cizer; sunucu kaldirma
   * denemesini zaten 400 ile reddediyor.
   *
   * Eski sunucu surumu bu alani gondermeyebilir; okuyan taraf yerel aynaya
   * (OWNER_LOCKED_PERMISSIONS) duser.
   */
  ownerLocked?: string[];
}

let kaymaBildirildi = false;

/**
 * Yetki katalogu. Etiket, aciklama ve gruplama SUNUCUDAN gelir; arayuz
 * ekrani bu yanittan cizer. Katalog kisisel veri icermez ve nadiren degisir,
 * sunucu da bir saatlik onbellek basligi gonderiyor.
 */
export function usePermissionCatalog(enabled = true) {
  return useQuery({
    queryKey: ['staff-permission-catalog'],
    queryFn: async () => {
      const katalog = await api
        .get<{ data: PermissionCatalog }>('/api/staff-permissions')
        .then(unwrap);

      // Gelistirme modunda kayma uyarisi: lib/permissions.ts sunucudaki
      // katalogun aynasi; biri digerinden kayarsa gizleme mantigi sessizce
      // yanlis calisir. Uretimde sessiz.
      if (process.env.NODE_ENV !== 'production' && !kaymaBildirildi) {
        const sunucudaki = new Set(katalog.groups.flatMap((g) => g.permissions.map((p) => p.key)));
        const eksik = ALL_PERMISSIONS.filter((k) => !sunucudaki.has(k));
        const fazla = [...sunucudaki].filter((k) => !(ALL_PERMISSIONS as string[]).includes(k));
        // Kilitli anahtarlar da ayni sekilde aynalaniyor: menu gizlemesi
        // katalog istegini beklemeden yerel listeyi kullaniyor.
        const kilitli = katalog.ownerLocked ?? [];
        const kilitKaydi =
          kilitli.length > 0 &&
          (kilitli.length !== OWNER_LOCKED_PERMISSIONS.length ||
            kilitli.some((k) => !(OWNER_LOCKED_PERMISSIONS as string[]).includes(k)));

        if (eksik.length || fazla.length || kilitKaydi) {
          kaymaBildirildi = true;
          console.warn(
            '[yetki] lib/permissions.ts sunucu katalogundan kaydi.',
            {
              arayuzdeFazla: eksik,
              sunucudaYeni: fazla,
              ...(kilitKaydi && { sunucudakiKilitli: kilitli }),
            },
          );
        }
      }

      return katalog;
    },
    enabled,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
}
