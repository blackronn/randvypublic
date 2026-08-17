'use client';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import {
  OWNER_LOCKED_PERMISSIONS,
  permissionSetHas,
  type StaffPermission,
} from '@/lib/permissions';
import type { BusinessStaff } from '@/types';

/**
 * OTURUM ACAN KULLANICININ KENDI YETKILERI.
 *
 * Ayri bir uc yok; personel listesi (/staff/manage) zaten kisinin KENDI
 * kaydini her zaman donuyor (staff.view yetkisi olmayan personel icin yanit
 * yalnizca kendi satirindan ibaret) ve kendi satirinda `permissions` alani
 * her zaman dolu geliyor. Ayni sorgu anahtari personel ekraniyla paylasiliyor;
 * boylece panelde tek istek atiliyor.
 *
 * ISLETME SAHIBI DE ARTIK KENDI LISTESINE TABI. Sahip kullanmadigi ekranlari
 * kapatip paneli sadelestirebiliyor; sorgu onun icin de calisir. Kural
 * sunucudaki hasPermission ile ayni:
 *   - kayitli liste BOSSA hic kisit yok, her sey acik. Bos listeyi "hicbir sey
 *     yapamaz" saymak yanlis olurdu: staff kaydi hic olmayan sahipler de bos
 *     liste ile gelir ve panelden tamamen dislanirlardi.
 *   - liste DOLUYSA o liste gecerli, OWNER_LOCKED_PERMISSIONS haric: onlar
 *     sahipte her zaman acik kalir.
 */
export function useMyPermissions() {
  const { data: business, staffId, isOwner } = useOwnedBusiness();

  const staffQuery = useQuery({
    queryKey: ['staff-manage', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessStaff[] }>(`/api/businesses/${business!.id}/staff/manage`)
        .then(unwrap),
    enabled: !!business,
    staleTime: 60_000,
  });

  const permissions = useMemo(() => {
    const liste = staffQuery.data ?? [];
    // Kendi kaydi: once staffId ile eslesen satir.
    const eslesen = staffId ? liste.find((s) => s.id === staffId) : undefined;
    // Sahip icin yedek yol: sunucu kendi satirini `isOwner` ile isaretliyor.
    // Sahipte tek satirlik yedege DUSULMEZ; sahip tum listeyi gorur ve tek
    // personeli varsa o satiri kendi kaydi sanmak yetkilerini karistirirdi.
    const kendi =
      eslesen ??
      (isOwner
        ? liste.find((s) => s.isOwner)
        : // Eski oturum: staffId gelmediyse tek satirlik yanitta o satir
          // kisinin kendisidir.
          liste.length === 1
          ? liste[0]
          : undefined);
    return new Set<string>(kendi?.permissions ?? []);
  }, [staffQuery.data, staffId, isOwner]);

  // Yukleme bitmeden "yetkin yok" demek yanlis olur; ekran bosken kirik
  // gorunmemesi icin cagiran taraf bu bayraga bakar.
  const isLoading = !business || staffQuery.isPending;

  const can = useMemo(() => {
    if (!isOwner) {
      return (permission: StaffPermission) => permissionSetHas(permissions, permission);
    }
    // Sahipte YUKLENIRKEN tam yetki varsayilir: sahiplerin buyuk cogunlugu
    // kisitsiz ve menunun her acilista bos yanip sonmesi anlamsiz olurdu.
    // Liste gelince kisitlanmis sahibin menusu daralir.
    if (isLoading || permissions.size === 0) return () => true;
    return (permission: StaffPermission) =>
      (OWNER_LOCKED_PERMISSIONS as string[]).includes(permission) ||
      permissionSetHas(permissions, permission);
  }, [isOwner, isLoading, permissions]);

  return { can, isOwner, isLoading, permissions };
}
