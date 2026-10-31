'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useVerifyEmail } from '@/hooks/useAuth';
import { api } from '@/lib/api';

const RESEND_COOLDOWN = 60;

function formatDisplayPhone(p?: string | null): string | null {
  if (!p) return null;
  const digits = p.replace(/\D/g, '');
  const local = digits.length >= 10 ? digits.slice(-10) : digits;
  if (local.length !== 10) return p;
  return `+90 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6, 8)} ${local.slice(8)}`;
}

function VerifyEmailInner() {
  const router = useRouter();
  const params = useSearchParams();
  const email = params.get('email') ?? '';
  const phone = params.get('phone') ?? '';
  const displayPhone = formatDisplayPhone(phone);
  const urlToken = params.get('token') ?? '';

  const [apiError, setApiError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(RESEND_COOLDOWN);
  const [emailResendCountdown, setEmailResendCountdown] = useState(0);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const verify = useVerifyEmail();

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = window.setInterval(
      () => setResendCountdown((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [resendCountdown]);

  useEffect(() => {
    if (emailResendCountdown <= 0) return;
    const timer = window.setInterval(
      () => setEmailResendCountdown((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [emailResendCountdown]);

  async function resendCode(channel?: 'email' | 'whatsapp') {
    if (!email) return;
    if (channel === 'email' && emailResendCountdown > 0) return;
    if (!channel && resendCountdown > 0) return;

    setResendMessage(null);
    if (channel === 'email') setIsSendingEmail(true);
    try {
      const response = await api.post('/api/auth/resend-verification', { email, channel });
      setResendMessage(
        response.data?.data?.message
          ?? (channel === 'email'
            ? 'Doğrulama kodunu e-posta adresinize gönderdik. Lütfen gelen kutunuzu ve Spam klasörünüzü kontrol edin.'
            : 'Yeni doğrulama kodunu WhatsApp ile gönderdik.'),
      );
      if (channel === 'email') {
        setEmailResendCountdown(RESEND_COOLDOWN);
      } else {
        setResendCountdown(RESEND_COOLDOWN);
      }
    } catch (error: any) {
      setResendMessage(error?.response?.data?.message ?? 'Kod yeniden gönderilemedi. Tekrar dene.');
    } finally {
      if (channel === 'email') setIsSendingEmail(false);
    }
  }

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
      <h1 className="text-2xl font-bold mb-2">Hesabını Doğrula</h1>
      {displayPhone ? (
        <p className="text-ink-dim text-sm mb-4 leading-relaxed">
          Doğrulama kodunu <span className="font-semibold text-ink">{displayPhone}</span> numaralı hattına <span className="font-semibold text-emerald-600">WhatsApp</span> üzerinden ilettik.
        </p>
      ) : (
        <p className="text-ink-dim text-sm mb-4 leading-relaxed">
          Doğrulama kodunu kayıt sırasında verdiğin cep telefonuna <span className="font-semibold text-emerald-600">WhatsApp</span> üzerinden ilettik.
        </p>
      )}

      {/* WhatsApp kullanmıyor musun ya da mesaj gelmedi mi? */}
      <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
        <p className="text-xs text-ink-mid mb-2.5 font-medium">
          ✉️ WhatsApp kullanmıyor musun ya da mesaj gelmedi mi?
        </p>
        <button
          type="button"
          onClick={() => void resendCode('email')}
          disabled={!email || emailResendCountdown > 0 || isSendingEmail}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-white text-ink border border-border-soft hover:bg-slate-50 transition shadow-sm disabled:opacity-50"
        >
          {isSendingEmail
            ? 'E-posta Gönderiliyor…'
            : emailResendCountdown > 0
            ? `E-posta Gönderildi (${emailResendCountdown}s)`
            : `E-posta ile Kod Al (${email || 'e-posta'})`}
        </button>
      </div>

      {apiError && (
        <div className="p-3 mb-4 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger text-left">
          {apiError}
        </div>
      )}

      {resendMessage && (
        <div className="p-3 mb-4 bg-emerald-50 border border-emerald-200 border-l-4 border-l-emerald-500 rounded-lg text-sm text-emerald-800 text-left">
          {resendMessage}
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
        WhatsApp mesajlarını ve e-postandaki{' '}
        <span className="text-ink-mid">Spam / Önemsiz</span> klasörünü kontrol et.
      </p>
      <Button
        type="button"
        variant="ghost"
        fullWidth
        className="mt-2"
        disabled={!email || resendCountdown > 0}
        onClick={() => void resendCode('whatsapp')}
      >
        {resendCountdown > 0
          ? `WhatsApp ile Kodu Tekrar Gönder (${resendCountdown}s)`
          : 'WhatsApp ile Kodu Tekrar Gönder'}
      </Button>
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
