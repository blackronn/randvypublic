'use client';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { api } from '@/lib/api';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { QRShareCard } from '@/components/business/QRShareCard';
import { AddressPicker, emptyAddress, type AddressState } from '@/components/business/AddressPicker';

interface Form {
  name: string;
  description: string;
  phone: string;
  email: string;
  website: string;
  cancellationMinHours: number;
}

type AddressErrors = Partial<Record<'street' | 'city' | 'district' | 'postalCode', string>>;

/**
 * Sunucunun 422 yanıtındaki alan hatalarını alan → mesaj haritasına çevirir.
 * Şekil: `{ details: [{ field, message }] }` (utils/errors.ts formatValidationErrors).
 */
function fieldErrorsOf(e: any): Record<string, string> {
  const list: any[] = e?.response?.data?.details ?? [];
  const out: Record<string, string> = {};
  for (const item of Array.isArray(list) ? list : []) {
    const key = String(item?.field ?? '');
    if (key && !out[key]) out[key] = String(item?.message ?? 'Geçersiz değer');
  }
  return out;
}

export default function BusinessProfilePage(): React.JSX.Element {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();
  // Bilgileri gormek ile degistirmek ayri anahtarlar.
  const canEdit = can(PERMISSIONS.SETTINGS_MANAGE);
  const { register, handleSubmit, reset, watch, formState: { isSubmitting } } = useForm<Form>();
  const [address, setAddress] = useState<AddressState>(emptyAddress);
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const watchedName = watch('name');
  // Isim degisse de slug (URL, QR kod) sabit kalir; kullanici bunu bilsin.
  const nameChanged = !!business && watchedName !== undefined && watchedName !== business.name;

  useEffect(() => {
    if (business) {
      reset({
        name: business.name,
        description: business.description ?? '',
        phone: business.phone ?? '',
        email: business.email ?? '',
        website: (business as any).website ?? '',
        cancellationMinHours: (business as any).cancellationMinHours ?? 2,
      });
      const a = business.address;
      setAddress(
        a
          ? {
              street: a.street ?? '',
              city: a.city ?? '',
              district: a.district ?? '',
              postalCode: a.postalCode ?? '',
              latitude: a.latitude ?? null,
              longitude: a.longitude ?? null,
            }
          : emptyAddress,
      );
    }
  }, [business, reset]);

  const onSubmit = async (data: Form) => {
    if (!business) return;
    setSaved(false);
    setSaveError(null);
    setFieldErrors({});
    setAddressErrors({});

    // Adres kismen doluysa kaydetme: sunucu street+city'yi zorunlu tutar.
    const addressTouched = !!(address.street || address.city || address.district || address.postalCode);
    if (addressTouched && (!address.street.trim() || !address.city.trim())) {
      setAddressErrors({
        ...(!address.street.trim() && { street: 'Açık adres zorunlu' }),
        ...(!address.city.trim() && { city: 'İl zorunlu' }),
      });
      setSaveError('Adres eksik: açık adres ve il girilmeli.');
      return;
    }

    try {
      // Bos string `isURL`/`isEmail` dogrulamasina takilir; sunucu null'i "temizle" sayar.
      await api.put(`/api/businesses/${business.id}`, {
        name: data.name.trim(),
        description: data.description.trim() || null,
        phone: data.phone.trim(),
        email: data.email.trim() || null,
        website: data.website.trim() || null,
        cancellationMinHours: Number(data.cancellationMinHours) || 2,
      });

      if (addressTouched) {
        // Koordinat gonderilmezse sunucu adres metninden geocode etmeyi dener.
        await api.put(`/api/businesses/${business.id}/address`, {
          street: address.street.trim(),
          city: address.city.trim(),
          district: address.district.trim() || null,
          postalCode: address.postalCode.trim() || null,
          ...(address.latitude != null && address.longitude != null
            ? { latitude: address.latitude, longitude: address.longitude }
            : {}),
        });
      }

      // Form ve diger panel sayfalari taze veriyi gorsun.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['auth', 'me', 'business'] }),
        qc.invalidateQueries({ queryKey: ['business-detail', business.slug] }),
      ]);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: any) {
      const errs = fieldErrorsOf(e);
      setFieldErrors(errs);
      setAddressErrors({
        street: errs['street'],
        city: errs['city'],
        district: errs['district'],
        postalCode: errs['postalCode'],
      });
      setSaveError(e.response?.data?.message ?? e.response?.data?.error ?? e.message ?? 'Kayıt başarısız');
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-3xl space-y-6">
      <PanelHeader title="İşletme Bilgileri" subtitle="İşletme adı, adres ve iletişim bilgilerini düzenle" />

      {/* QR & Online Randevu Linki */}
      {business?.slug && (
        <QRShareCard slug={business.slug} name={business.name} />
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="bg-white rounded-xl border border-border-soft p-6 space-y-4">
          <Input label="İşletme Adı" disabled={!canEdit} error={fieldErrors.name} {...register('name')} />
          {nameChanged && business?.slug && (
            <p className="text-xs text-ink-dim -mt-2">
              Adı değiştirsen de randevu linkin ve QR kodun aynı kalır: <span className="font-mono">/{business.slug}</span>
            </p>
          )}
          <div>
            <label className="text-sm font-medium text-ink-mid mb-1.5 block">Açıklama</label>
            <textarea
              rows={4}
              disabled={!canEdit}
              {...register('description')}
              className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-surface-low disabled:opacity-60"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Telefon" disabled={!canEdit} error={fieldErrors.phone} {...register('phone')} />
            <Input label="E-posta" type="email" disabled={!canEdit} error={fieldErrors.email} {...register('email')} />
          </div>
          <Input label="Web Site" disabled={!canEdit} error={fieldErrors.website} {...register('website')} />
        </div>

        <div className="bg-white rounded-xl border border-border-soft p-6 space-y-4">
          <div>
            <h3 className="font-semibold">Adres</h3>
            <p className="text-xs text-ink-dim mt-0.5">Müşteriler arama sonuçlarında ve işletme sayfasında bu adresi görür.</p>
          </div>
          <AddressPicker
            value={address}
            onChange={setAddress}
            disabled={!canEdit}
            errors={addressErrors}
          />
        </div>

        <div className="bg-white rounded-xl border border-border-soft p-6 space-y-4">
          <div>
            <h3 className="font-semibold">Randevu İptal Politikası</h3>
            <p className="text-xs text-ink-dim mt-0.5">
              Müşterilerin randevuyu kendi başlarına en geç ne kadar süre öncesine kadar iptal edebileceğini belirleyin.
            </p>
          </div>
          <div>
            <label className="text-sm font-medium text-ink-mid mb-1.5 block">
              İptal Süresi Sınırı
            </label>
            <select
              disabled={!canEdit}
              {...register('cancellationMinHours', { valueAsNumber: true })}
              className="w-full sm:w-72 p-2.5 rounded-lg border border-border-soft text-sm bg-white focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:bg-surface-low disabled:opacity-60"
            >
              <option value={1}>1 saat öncesine kadar</option>
              <option value={2}>2 saat öncesine kadar (Varsayılan)</option>
              <option value={4}>4 saat öncesine kadar</option>
              <option value={12}>12 saat öncesine kadar</option>
              <option value={24}>24 saat öncesine kadar</option>
            </select>
            <p className="text-xs text-ink-dim mt-1.5">
              Randevu saatine bu süreden daha az kaldığında müşteriler randevuyu online olarak iptal edemez; sizinle iletişime geçmeleri gerekir.
            </p>
          </div>
        </div>

        {saveError && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{saveError}</p>}
        {saved && <p className="text-sm text-success bg-emerald-50 px-3 py-2 rounded-lg">Değişiklikler kaydedildi.</p>}
        {canEdit ? (
          <div className="flex justify-end">
            <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
              {isSubmitting ? 'Kaydediliyor…' : 'Kaydet'}
            </Button>
          </div>
        ) : (
          <p className="text-xs text-ink-dim">Bu bilgileri düzenlemek için "Ayarları yönet" yetkisi gerekir.</p>
        )}
      </form>
    </div>
  );
}
