'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useRegister } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

const schema = z.object({
  firstName: z.string().min(2, 'En az 2 karakter'),
  lastName: z.string().min(2, 'En az 2 karakter'),
  email: z.string().email('Geçerli bir e-posta girin'),
  phone: z.string().optional(),
  password: z.string().min(6, 'En az 6 karakter'),
});
type FormData = z.infer<typeof schema>;

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterInner />
    </Suspense>
  );
}

function RegisterInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialRole = params.get('role') === 'business' ? 'BUSINESS_OWNER' : 'CUSTOMER';
  const [role, setRole] = useState<'CUSTOMER' | 'BUSINESS_OWNER'>(initialRole as any);
  const [apiError, setApiError] = useState<string | null>(null);
  const reg = useRegister();

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      const res = await reg.mutateAsync({ ...data, role });
      if (role === 'BUSINESS_OWNER') {
        router.push('/business-panel/onboarding');
      } else {
        router.push('/');
      }
      return res;
    } catch (e: any) {
      setApiError(e.response?.data?.error ?? 'Kayıt başarısız');
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Hesap oluştur</h1>
      <p className="text-ink-dim mb-8">Saniyeler içinde başla.</p>

      {/* Role switcher */}
      <div className="grid grid-cols-2 gap-2 mb-6 p-1 bg-surface-low rounded-lg">
        {[
          { v: 'CUSTOMER', label: 'Müşteriyim' },
          { v: 'BUSINESS_OWNER', label: 'İşletme sahibiyim' },
        ].map((opt) => (
          <button
            key={opt.v}
            type="button"
            onClick={() => setRole(opt.v as any)}
            className={cn(
              'h-10 rounded-md text-sm font-medium transition-colors',
              role === opt.v ? 'bg-white shadow-soft text-primary' : 'text-ink-dim',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="Ad" {...register('firstName')} error={errors.firstName?.message} />
          <Input label="Soyad" {...register('lastName')} error={errors.lastName?.message} />
        </div>
        <Input label="E-posta" type="email" {...register('email')} error={errors.email?.message} />
        <Input label="Telefon" {...register('phone')} placeholder="+90 5XX XXX XX XX" />
        <Input label="Şifre" type="password" {...register('password')} error={errors.password?.message} />
        {apiError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-danger">
            {apiError}
          </div>
        )}
        <Button type="submit" loading={reg.isPending} fullWidth size="lg">
          Kayıt Ol
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-dim">
        Zaten hesabın var mı?{' '}
        <Link href="/login" className="text-primary font-medium hover:underline">
          Giriş yap
        </Link>
      </p>
    </div>
  );
}
