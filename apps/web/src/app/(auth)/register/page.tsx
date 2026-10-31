'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { LegalConsent } from '@/components/auth/LegalConsent';
import { useRegister } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import { LEGAL } from '@/lib/legal-info';

const schema = z
  .object({
    firstName: z.string().min(2, 'En az 2 karakter'),
    lastName:  z.string().min(2, 'En az 2 karakter'),
    email:     z.string().email('Geçerli bir e-posta girin'),
    phone:     z
      .string()
      .min(1, 'Telefon zorunludur')
      .refine((v) => v.replace(/\D/g, '').length >= 10, 'Geçerli bir telefon girin'),
    password:  z
      .string()
      .min(8, 'En az 8 karakter')
      .regex(/[A-Z]/, 'Büyük harf içermeli')
      .regex(/[a-z]/, 'Küçük harf içermeli')
      .regex(/[0-9]/, 'Rakam içermeli'),
    passwordConfirm: z.string(),
  })
  .refine((d) => d.password === d.passwordConfirm, {
    message: 'Şifreler eşleşmiyor',
    path: ['passwordConfirm'],
  });

type FormData = z.infer<typeof schema>;

function PasswordStrength({ pw }: { pw: string }) {
  const checks = [pw.length >= 8, /[A-Z]/.test(pw), /[a-z]/.test(pw), /[0-9]/.test(pw)];
  const score = checks.filter(Boolean).length;
  if (!pw) return null;
  const bar = ['bg-danger', 'bg-danger', 'bg-warning', 'bg-success', 'bg-success'];
  const label = ['', 'Zayıf', 'Zayıf', 'Orta', 'Güçlü'];
  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-1">
        {[1,2,3,4].map((i) => (
          <div key={i} className={cn('h-1 flex-1 rounded-full transition-colors', i <= score ? bar[score] : 'bg-surface-dim')} />
        ))}
      </div>
      <p className={cn('text-xs', score <= 2 ? 'text-danger' : score === 3 ? 'text-warning' : 'text-success')}>
        {label[score]}
      </p>
    </div>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const [apiError, setApiError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const reg = useRegister();

  const { register, handleSubmit, watch, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    mode: 'onChange',
  });
  const password = watch('password') ?? '';

  const onSubmit = async (data: FormData) => {
    setApiError(null);
    if (!consent) {
      setConsentError('Devam etmek için yasal metinleri onaylamanız gerekir.');
      return;
    }
    try {
      // Telefon zorunlu: rakamları al, son 10 haneyi +90 ile E.164'e çevir.
      const phone = `+90${data.phone.replace(/\D/g, '').slice(-10)}`;
      await reg.mutateAsync({
        ...data,
        phone,
        role: 'CUSTOMER',
        termsAccepted: true,
        termsVersion: LEGAL.versions.customerTerms,
      });
      router.push(`/verify-email?email=${encodeURIComponent(data.email)}&phone=${encodeURIComponent(phone)}`);
    } catch (e: any) {
      setApiError(e.response?.data?.message ?? e.response?.data?.error ?? 'Kayıt başarısız');
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Hesap oluştur</h1>
      <p className="text-ink-dim mb-8 text-sm">Saniyeler içinde başla.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="Ad" {...register('firstName')} error={errors.firstName?.message} />
          <Input label="Soyad" {...register('lastName')} error={errors.lastName?.message} />
        </div>
        <Input label="E-posta" type="email" {...register('email')} error={errors.email?.message} />
        <Input label="Telefon" {...register('phone')} placeholder="+90 5XX XXX XX XX" error={errors.phone?.message} />
        <div>
          <Input label="Şifre" type="password" {...register('password')} error={errors.password?.message} />
          <PasswordStrength pw={password} />
        </div>
        <Input label="Şifre tekrar" type="password" {...register('passwordConfirm')} error={errors.passwordConfirm?.message} />

        {apiError && (
          <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">
            {apiError}
          </div>
        )}

        <LegalConsent
          checked={consent}
          onChange={(v) => { setConsent(v); if (v) setConsentError(''); }}
          error={consentError}
        />

        <Button type="submit" loading={reg.isPending} fullWidth size="lg">
          Kayıt Ol
        </Button>
      </form>

      <div className="mt-6 p-4 bg-surface-low rounded-xl border border-border-soft text-center">
        <p className="text-sm font-medium text-ink mb-1">İşletme sahibi misin?</p>
        <p className="text-xs text-ink-dim mb-3">İşletme hesabı için ayrı bir kayıt akışı var.</p>
        <Link
          href="/register-business"
          className="inline-flex h-9 px-4 items-center bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-700 transition-colors"
        >
          İşletme Kaydı Aç
        </Link>
      </div>

      <p className="mt-4 text-center text-sm text-ink-dim">
        Zaten hesabın var mı?{' '}
        <Link href="/login" className="text-primary font-medium hover:underline">
          Giriş yap
        </Link>
      </p>
    </div>
  );
}
