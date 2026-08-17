'use client';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { permissionSetHas, type StaffPermission } from '@/lib/permissions';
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
 * ISLETME SAHIBI ICIN SORGU BEKLENMEZ: sahibin yetkisi kisitlanamaz, can()
 * dogrudan true doner ve menu ilk boyamada eksiksiz cizilir.
 */
export function useMyPermissions() {
  const { data: business, staffId, isOwner } = useOwnedBusiness();

  const staffQuery = useQuery({
    queryKey: ['staff-manage', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessStaff[] }>(`/api/businesses/${business!.id}/staff/manage`)
        .then(unwrap),
    enabled: !!business && !isOwner,
    staleTime: 60_000,
  });

  const permissions = useMemo(() => {
    const liste = staffQuery.data ?? [];
    // Kendi kaydi: staffId ile eslesen satir. staffId gelmediyse (eski oturum)
    // tek satirlik yanitta o satir zaten kisinin kendisidir.
    const kendi =
      liste.find((s) => s.id === staffId) ?? (liste.length === 1 ? liste[0] : undefined);
    return new Set<string>(kendi?.permissions ?? []);
  }, [staffQuery.data, staffId]);

  // Yukleme bitmeden "yetkin yok" demek yanlis olur; ekran bosken kirik
  // gorunmemesi icin cagiran taraf bu bayraga bakar.
  const isLoading = !isOwner && (!business || staffQuery.isPending);

  const can = useMemo(() => {
    if (isOwner) return () => true;
    return (permission: StaffPermission) => permissionSetHas(permissions, permission);
  }, [isOwner, permissions]);

  return { can, isOwner, isLoading, permissions };
}
