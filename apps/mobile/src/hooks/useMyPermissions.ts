import { useMemo } from 'react';
import { useApiQuery } from '@/hooks/useApi';
import { useAuthStore } from '@/stores/auth.store';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import {
  OWNER_LOCKED_PERMISSIONS,
  PERM,
  permissionsAllow,
  type PermissionKey,
} from '@/constants/permissions';

/**
 * OTURUM ACAN KISININ BU ISLETMEDEKI YETKILERI.
 *
 * Sunucu `/staff/manage` uctan herkesin yetki listesini vermez; ama KISININ
 * KENDI listesi her zaman doner (bkz. staff.service.ts listAll). Arayuz
 * ekranlari buna gore gizlenir.
 *
 * Sorgu anahtari `useOwnedBusiness` icindeki personel sorgusuyla AYNI —
 * react-query ikisini tek istekte birlestirir, ekstra ag trafigi olmaz.
 *
 * ARAYUZDE GIZLEMEK GUVENLIK DEGILDIR. Her uc sunucuda ayrica
 * `assertPermission` ile korunuyor; buradaki gizleme yalnizca kullaniciya
 * dokunamayacagi bir dugmeyi gostermemek icin.
 */
interface MyStaffRecord {
  id: string;
  userId?: string | null;
  permissions?: string[];
}

export interface MyPermissions {
  /**
   * Isletme sahibi mi? Sahip ARTIK KENDINI KISITLAYABILIR — bu bayrak tek
   * basina "her seye yetkili" demek degildir, `has` ile sorulmali.
   */
  isOwner: boolean;
  /** Kendi personel kaydinin id'si; sahibin de bir kaydi olabilir. */
  staffId: string | null;
  permissions: string[];
  isLoading: boolean;
  /** Tek yetki sorusu. Genis yetki dar yetkiyi kapsar. */
  has: (permission: PermissionKey) => boolean;
  /** Verilenlerden EN AZ BIRI varsa true — menu bolumu acilirken kullanilir. */
  hasAny: (...permissions: PermissionKey[]) => boolean;
}

export function useMyPermissions(): MyPermissions {
  const { businessId, isOwner, isLoading: businessLoading } = useOwnedBusiness();
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.user?.role);

  const { data, isLoading } = useApiQuery<MyStaffRecord[]>(
    ['business-staff-me', businessId],
    `/api/businesses/${businessId}/staff/manage`,
    { enabled: !!businessId && (role === 'BUSINESS_OWNER' || role === 'STAFF') },
  );

  return useMemo(() => {
    const mine = Array.isArray(data) ? data.find((s) => s.userId === userId) ?? null : null;
    const permissions = mine?.permissions ?? [];

    // SAHIP ARTIK KOSULSUZ "HER SEYE YETKILI" DEGIL. Kullanmadigi ekranlari
    // kapatip paneli sadelestirebiliyor; menu gizlemesi de buna uymali, aksi
    // halde kapattigi ekran menude durur ve dokununca sunucudan 403 doner.
    //
    // Kural sunucudakiyle ayni (hasPermission):
    //  - kayitli listesi BOSSA hic kisit koymamis demektir, her sey acik;
    //  - liste DOLUYSA o liste gecerli, yalnizca yetki ekranina donus yolu
    //    (OWNER_LOCKED_PERMISSIONS) her zaman acik kalir.
    const has = (permission: PermissionKey) => {
      if (isOwner) {
        if (permissions.length === 0) return true;
        if (OWNER_LOCKED_PERMISSIONS.includes(permission)) return true;
      }
      return permissionsAllow(permissions, permission);
    };

    return {
      isOwner,
      staffId: mine?.id ?? null,
      permissions,
      // Isletme henuz cozulmediyse de cevap BILINMIYOR demektir. Aksi halde
      // ilk karede "yetkisi yok" gibi davranip menuyu bosaltiyor, isletme
      // gelince yeniden dolduruyorduk — ekran yanip sonuyordu.
      isLoading: businessLoading || (!!businessId && isLoading),
      has,
      hasAny: (...list: PermissionKey[]) => list.some(has),
    };
  }, [data, userId, isOwner, businessId, isLoading, businessLoading]);
}

export { PERM };
export type { PermissionKey };
