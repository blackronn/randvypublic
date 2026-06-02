'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api } from '@/lib/api';
import { useServiceCategories } from '@/hooks/useBusinesses';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

const schema = z.object({
  name: z.string().min(2, 'En az 2 karakter'),
  description: z.string().optional(),
  categoryId: z.string().uuid('Kategori seç'),
  phone: z.string().min(7, 'Telefon zorunlu'),
  email: z.string().email().optional().or(z.literal('')),
  street: z.string().min(2),
  city: z.string().min(2),
  district: z.string().optional(),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
});
type Form = z.infer<typeof schema>;

export default function OnboardingPage() {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const { data: categories } = useServiceCategories();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { latitude: 41.0082, longitude: 28.9784 },
  });

  const onSubmit = async (data: Form) => {
    setErr(null);
    try {
      await api.post('/api/businesses', {
        name: data.name,
        description: data.description,
        categoryId: data.categoryId,
        phone: data.phone,
        email: data.email || null,
        address: {
          street: data.street,
          city: data.city,
          district: data.district || null,
          latitude: data.latitude,
          longitude: data.longitude,
        },
      });
      router.push('/business-panel');
    } catch (e: any) {
      setErr(e.response?.data?.message ?? e.response?.data?.error ?? 'İşletme oluşturulamadı');
    }
  };

  return (
    <div className="p-6 sm:p-12 max-w-2xl mx-auto">
      <h1 className="text-3xl font-bold mb-2">İşletmeni oluştur</h1>
      <p className="text-ink-dim mb-8">Birkaç dakika içinde online randevu almaya başla.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="bg-white rounded-2xl border border-border-soft p-6 space-y-4">
        <Input label="İşletme Adı" {...register('name')} error={errors.name?.message} />

        <div>
          <label className="text-sm font-medium text-ink-mid mb-1.5 block">Kategori</label>
          <select
            {...register('categoryId')}
            className="h-11 w-full rounded-lg border border-border bg-white px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="">Seç...</option>
            {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.categoryId && <span className="text-xs text-danger">{errors.categoryId.message}</span>}
        </div>

        <div>
          <label className="text-sm font-medium text-ink-mid mb-1.5 block">Açıklama</label>
          <textarea
            rows={3}
            {...register('description')}
            className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Telefon" {...register('phone')} error={errors.phone?.message} />
          <Input label="E-posta" type="email" {...register('email')} />
        </div>

        <Input label="Adres (sokak/cadde)" {...register('street')} error={errors.street?.message} />

        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Şehir" {...register('city')} error={errors.city?.message} />
          <Input label="İlçe" {...register('district')} />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Enlem" type="number" step="any" {...register('latitude')} />
          <Input label="Boylam" type="number" step="any" {...register('longitude')} />
        </div>

        {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-danger">{err}</div>}
        <Button type="submit" loading={isSubmitting} fullWidth size="lg">İşletmeyi Oluştur</Button>
      </form>
    </div>
  );
}
