'use client';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { ALL_PERMISSIONS } from '@/lib/permissions';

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
  defaults: string[];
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
        if (eksik.length || fazla.length) {
          kaymaBildirildi = true;
          console.warn(
            '[yetki] lib/permissions.ts sunucu katalogundan kaydi.',
            { arayuzdeFazla: eksik, sunucudaYeni: fazla },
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
