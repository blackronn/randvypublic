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

  const [apiError, setApiError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const verify = useVerifyEmail();

  async function submit(token: string) {
    setApiError(null);
    try {
      await verify.mutateAsync({ token, email }); // doğrular + otomatik giriş (setAuth)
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

  // E-postadaki "E-postamı Doğrula" butonundan ?token= ile gelindiyse otomatik doğrula
  useEffect(() => {
    if (urlToken) void submit(urlToken);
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

  // Maildeki linkten gelindi → otomatik doğrulanıyor (spinner)
  if (urlToken && !apiError) {
    return (
      <div className="text-center py-6">
        <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-primary/10 grid place-items-center">
          <div className="w-7 h-7 rounded-full border-[3px] border-primary border-t-transparent animate-spin" />
        </div>
        <h1 className="text-2xl font-bold mb-2">E-posta doğrulanıyor</h1>
        <p className="text-ink-dim text-sm">Lütfen bekle…</p>
      </div>
    );
  }

  // Kayıt sonrası (token yok) → e-postadaki 6 haneli kodu gir VEYA butona tıkla.
  return (
    <div className="text-center">
      <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-primary/10 grid place-items-center">
        <svg viewBox="0 0 24 24" className="w-8 h-8 text-primary" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
      </div>
      <h1 className="text-2xl font-bold mb-2">Hesabini dogrula</h1>
      <p className="text-ink-dim text-sm mb-6 leading-relaxed">
        {email ? (
          <>
            <span className="font-medium text-ink">{email}</span> hesabin icin
          </>
        ) : (
          'Hesabin icin'
        )}{' '}
        6 haneli bir dogrulama kodu gonderdik. WhatsApp mesajlarini ve e-posta gelen kutunu kontrol et.
        Kodu asagiya gir ya da e-postadaki dogrulama butonuna tikla.
      </p>

      {apiError && (
        <div className="p-3 mb-4 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger text-left">
          {apiError}
        </div>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const c = code.trim();
          if (c.length !== 6) return;
          setSubmitting(true);
          await submit(c);
          setSubmitting(false);
        }}
        className="space-y-3"
      >
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="______"
          aria-label="6 haneli doğrulama kodu"
          className="text-center text-2xl font-bold tracking-[0.5em] h-14"
        />
        <Button type="submit" fullWidth size="lg" loading={submitting} disabled={code.length !== 6}>
          Doğrula
        </Button>
      </form>

      <p className="mt-5 text-sm text-ink-dim">
        Gelmedi mi? WhatsApp mesajlarini ve <span className="text-ink-mid">Spam / Onemsiz</span> klasorunu kontrol et.
      </p>
      <p className="mt-3 text-sm text-ink-dim">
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
