'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useLogin } from '@/hooks/useAuth';

const schema = z.object({
  email: z.string().email('Geçerli bir e-posta girin'),
  password: z.string().min(6, 'En az 6 karakter'),
});
type FormData = z.infer<typeof schema>;

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginInner />
    </Suspense>
  );
}

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  // GÜVENLİK: yalnızca aynı-origin göreli yollara izin ver. `//evil.com` veya
  // `https://evil.com` gibi mutlak/protokol-göreli değerler açık yönlendirme (phishing)
  // yaratırdı; bunları reddedip '/' kullan.
  const rawRedirect = params.get('redirect') ?? '/';
  const redirect = rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '/';
  const [apiError, setApiError] = useState<string | null>(null);
  const login = useLogin();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    try {
      const res = await login.mutateAsync(data);
      // Geçici şifreyle giriş (personel ilk giriş) → zorunlu şifre değiştirme
      if ((res.user as { mustChangePassword?: boolean }).mustChangePassword) {
        router.push('/change-password');
        return;
      }
      // İşletme sahibiyse panel'e
      if (res.user.role === 'BUSINESS_OWNER' || res.user.role === 'STAFF') {
        router.push('/business-panel');
      } else {
        router.push(redirect);
      }
    } catch (e: any) {
      const status = e?.response?.status;
      const message = String(e?.response?.data?.message ?? '');
      if (status === 403 && message.toLocaleLowerCase('tr').includes('doğrulanmamış')) {
        const next = typeof window !== 'undefined' && localStorage.getItem('pendingBusiness')
          ? '&next=business'
          : '';
        router.push(`/verify-email?email=${encodeURIComponent(data.email)}${next}`);
        return;
      }
      setApiError(e.response?.data?.error ?? message ?? 'Giriş başarısız');
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Tekrar hoş geldin</h1>
      <p className="text-ink-dim mb-8">Devam etmek için giriş yap.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input
          label="E-posta"
          type="email"
          autoComplete="email"
          {...register('email')}
          error={errors.email?.message}
        />
        <Input
          label="Şifre"
          type="password"
          autoComplete="current-password"
          {...register('password')}
          error={errors.password?.message}
        />
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm text-primary hover:underline">
            Şifremi unuttum
          </Link>
        </div>
        {apiError && (
          <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">
            {apiError}
          </div>
        )}
        <Button type="submit" loading={login.isPending} fullWidth size="lg">
          Giriş Yap
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-dim">
        Hesabın yok mu?{' '}
        <Link href="/register" className="text-primary font-medium hover:underline">
          Kayıt ol
        </Link>
      </p>
    </div>
  );
}
