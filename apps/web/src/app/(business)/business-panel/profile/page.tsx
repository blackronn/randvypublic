'use client';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { api } from '@/lib/api';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { QRShareCard } from '@/components/business/QRShareCard';

interface Form {
  name: string;
  description: string;
  phone: string;
  email: string;
  website: string;
}

export default function BusinessProfilePage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  // Bilgileri gormek ile degistirmek ayri anahtarlar.
  const canEdit = can(PERMISSIONS.SETTINGS_MANAGE);
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<Form>();
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (business) {
      reset({
        name: business.name,
        description: business.description ?? '',
        phone: business.phone ?? '',
        email: business.email ?? '',
        website: (business as any).website ?? '',
      });
    }
  }, [business, reset]);

  const onSubmit = async (data: Form) => {
    if (!business) return;
    setSaved(false);
    setSaveError(null);
    try {
      await api.put(`/api/businesses/${business.id}`, data);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: any) {
      setSaveError(e.response?.data?.message ?? e.response?.data?.error ?? 'Kayıt başarısız');
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-3xl space-y-6">
      <PanelHeader title="İşletme Bilgileri" subtitle="İşletme adı, adres ve iletişim bilgilerini düzenle" />

      {/* QR & Online Randevu Linki */}
      {business?.slug && (
        <QRShareCard slug={business.slug} name={business.name} />
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="bg-white rounded-xl border border-border-soft p-6 space-y-4">
        <Input label="İşletme Adı" disabled={!canEdit} {...register('name')} />
        <div>
          <label className="text-sm font-medium text-ink-mid mb-1.5 block">Açıklama</label>
          <textarea
            rows={4}
            disabled={!canEdit}
            {...register('description')}
            className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Telefon" disabled={!canEdit} {...register('phone')} />
          <Input label="E-posta" type="email" disabled={!canEdit} {...register('email')} />
        </div>
        <Input label="Web Site" disabled={!canEdit} {...register('website')} />
        {saveError && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{saveError}</p>}
        {saved && <p className="text-sm text-success bg-emerald-50 px-3 py-2 rounded-lg">Değişiklikler kaydedildi.</p>}
        {canEdit && (
          <div className="flex justify-end">
            <Button type="submit" loading={isSubmitting}>Kaydet</Button>
          </div>
        )}
      </form>
    </div>
  );
}
