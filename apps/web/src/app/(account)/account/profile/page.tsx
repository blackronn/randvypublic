'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { useAuthStore } from '@/stores/auth.store';
import { useUpdateMe } from '@/hooks/useAuth';

const schema = z.object({
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  phone: z.string().optional(),
});
type FormData = z.infer<typeof schema>;

export default function ProfilePage() {
  const { user } = useAuthStore();
  const update = useUpdateMe();
  const [saved, setSaved] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      phone: user?.phone ?? '',
    },
  });

  if (!user) return null;

  const onSubmit = async (data: FormData) => {
    await update.mutateAsync(data);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Profilim</h1>

      <div className="bg-white rounded-xl border border-border-soft p-6">
        <div className="flex items-center gap-4 pb-6 border-b border-border-soft mb-6">
          <Avatar src={user.avatarUrl} name={`${user.firstName} ${user.lastName}`} size={72} />
          <div>
            <p className="font-semibold text-lg">{user.firstName} {user.lastName}</p>
            <p className="text-sm text-ink-dim">{user.email}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-w-md">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Ad" {...register('firstName')} error={errors.firstName?.message} />
            <Input label="Soyad" {...register('lastName')} error={errors.lastName?.message} />
          </div>
          <Input label="Telefon" {...register('phone')} />
          <Input label="E-posta" value={user.email} disabled />
          <div className="flex items-center gap-3">
            <Button type="submit" loading={update.isPending}>Kaydet</Button>
            {saved && <span className="text-sm text-success">✓ Kaydedildi</span>}
          </div>
        </form>
      </div>
    </div>
  );
}
