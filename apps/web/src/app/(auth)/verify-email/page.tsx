'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useVerifyEmail } from '@/hooks/useAuth';
import { api } from '@/lib/api';

function VerifyEmailInner() {
  const router = useRouter();
  const params = useSearchParams();
  const email = params.get('email') ?? '';
  const urlToken = params.get('token') ?? '';

  const [code, setCode] = useState(urlToken);
  const [apiError, setApiError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const verify = useVerifyEmail();

  async function submit(token: string) {
    setApiError(null);
    try {
      await verify.mutateAsync(token); // doğrular + otomatik giriş (setAuth)
      const next = params.get('next');
      if (next === 'business') {
        // İşletme kaydı: bekleyen işletmeyi şimdi (giriş yapılmış halde) oluştur
        const pending = localStorage.getItem('pendingBusiness');
        if (pending) {
          try {
            await api.post('/api/businesses', JSON.parse(pending));
            localStorage.removeItem('pendingBusiness');
          } catch (err: any) {
            // Sessizce yutma — hatayı göster, veriyi koru
            setApiError(
              'Hesabın doğrulandı ✓ ama işletme oluşturulamadı: ' +
                (err?.response?.data?.message ?? err?.message ?? 'bilinmeyen hata') +
                '. Panele yönlendiriliyorsun.',
            );
            setTimeout(() => router.push('/business-panel'), 2800);
            return;
          }
        }
        setDone(true);
        setTimeout(() => router.push('/business-panel'), 1400);
      } else {
        setDone(true);
        setTimeout(() => router.push('/'), 1400);
      }
    } catch (e: any) {
      setApiError(e?.response?.data?.message ?? 'Doğrulama başarısız. Kodu kontrol et.');
    }
  }

  // E-postadaki linkten ?token= ile gelindiyse otomatik doğrula
  useEffect(() => {
    if (/^\d{6}$/.test(urlToken)) void submit(urlToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (done) {
    return (
      <div className="text-center py-6">
        <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-primary/10 grid place-items-center">
          <svg viewBox="0 0 24 24" className="w-8 h-8 text-primary" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold mb-2">E-posta doğrulandı</h1>
        <p className="text-ink-dim text-sm">Giriş yapılıyor, yönlendiriliyorsun.</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">E-postanı doğrula</h1>
      <p className="text-ink-dim mb-8 text-sm">
        {email ? (
          <>
            <span className="font-medium text-ink">{email}</span> adresine
          </>
        ) : (
          'E-postana'
        )}{' '}
        gönderdiğimiz 6 haneli kodu gir.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (/^\d{6}$/.test(code)) void submit(code);
        }}
        className="space-y-4"
      >
        <Input
          label="Doğrulama kodu"
          inputMode="numeric"
          autoFocus
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="••••••"
          className="text-center text-2xl tracking-[0.4em] font-semibold"
        />

        {apiError && (
          <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">
            {apiError}
          </div>
        )}

        <Button type="submit" loading={verify.isPending} disabled={!/^\d{6}$/.test(code)} fullWidth size="lg">
          Doğrula
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-dim">
        Kod gelmedi mi? <span className="text-ink-mid">Spam / Önemsiz</span> klasörünü kontrol et,
        ya da e-postadaki <span className="text-ink-mid">"E-postamı Doğrula"</span> butonuna tıkla.
      </p>
      <p className="mt-2 text-center text-sm text-ink-dim">
        <Link href="/login" className="text-primary font-medium hover:underline">
          Giriş sayfasına dön
        </Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="text-center text-ink-dim py-10">Yükleniyor</div>}>
      <VerifyEmailInner />
    </Suspense>
  );
}
