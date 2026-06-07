'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

function PasswordStrength({ pw }: { pw: string }) {
  const checks = [pw.length >= 8, /[A-Z]/.test(pw), /[a-z]/.test(pw), /[0-9]/.test(pw)];
  const score = checks.filter(Boolean).length;
  if (!pw) return null;
  const bar = ['bg-danger', 'bg-danger', 'bg-warning', 'bg-success', 'bg-success'];
  const label = ['', 'Zayıf', 'Zayıf', 'Orta', 'Güçlü'];
  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={cn('h-1 flex-1 rounded-full transition-colors', i <= score ? bar[score] : 'bg-surface-dim')} />
        ))}
      </div>
      <p className={cn('text-xs', score <= 2 ? 'text-danger' : score === 3 ? 'text-warning' : 'text-success')}>
        {label[score]}
      </p>
    </div>
  );
}

function ResetPasswordInner() {
  const sp = useSearchParams();
  const token = sp.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const valid =
    password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password);

  // Token yoksa: bağlantı bozuk / doğrudan girilmiş
  if (!token) {
    return (
      <div>
        <h1 className="text-3xl font-bold mb-2">Geçersiz bağlantı</h1>
        <p className="text-ink-dim mb-8 text-sm">
          Şifre sıfırlama bağlantısı eksik veya hatalı. Lütfen yeni bir bağlantı iste.
        </p>
        <Link href="/forgot-password">
          <Button fullWidth size="lg">Yeni bağlantı iste</Button>
        </Link>
        <Link href="/login" className="block mt-6 text-sm text-ink-dim hover:text-primary">
          ← Girişe dön
        </Link>
      </div>
    );
  }

  // Başarılı: şifre güncellendi
  if (done) {
    return (
      <div className="text-center py-6">
        <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-primary/10 grid place-items-center">
          <svg viewBox="0 0 24 24" className="w-8 h-8 text-primary" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold mb-2">Şifren güncellendi</h1>
        <p className="text-ink-dim text-sm mb-8">Artık yeni şifrenle giriş yapabilirsin.</p>
        <Link href="/login">
          <Button fullWidth size="lg">Giriş Yap</Button>
        </Link>
      </div>
    );
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!valid) {
      setErr('Şifre en az 8 karakter olmalı; büyük harf, küçük harf ve rakam içermeli.');
      return;
    }
    if (password !== confirm) {
      setErr('Şifreler eşleşmiyor.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/api/auth/reset-password', { token, newPassword: password });
      setDone(true);
    } catch (e: any) {
      setErr(
        e.response?.data?.message ??
          e.response?.data?.error ??
          'Bağlantı geçersiz veya süresi dolmuş. Lütfen yeni bir sıfırlama bağlantısı iste.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Yeni şifre belirle</h1>
      <p className="text-ink-dim mb-8 text-sm">Hesabın için güçlü bir şifre seç.</p>

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <Input
            label="Yeni şifre"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
          <PasswordStrength pw={password} />
        </div>
        <Input
          label="Yeni şifre (tekrar)"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={confirm && confirm !== password ? 'Şifreler eşleşmiyor' : undefined}
        />

        {err && (
          <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">
            {err}
          </div>
        )}

        <Button type="submit" loading={loading} fullWidth size="lg">
          Şifreyi Güncelle
        </Button>
      </form>

      <Link href="/login" className="block mt-6 text-sm text-ink-dim hover:text-primary">
        ← Girişe dön
      </Link>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-center text-ink-dim py-10">Yükleniyor</div>}>
      <ResetPasswordInner />
    </Suspense>
  );
}
