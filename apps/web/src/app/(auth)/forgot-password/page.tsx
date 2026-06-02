'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useForgotPassword } from '@/hooks/useAuth';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fp = useForgotPassword();

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await fp.mutateAsync(email);
      setSent(true);
    } catch (e: any) {
      setErr(e.response?.data?.error ?? 'İşlem başarısız');
    }
  };

  if (sent) {
    return (
      <div>
        <h1 className="text-3xl font-bold mb-2">E-postanı kontrol et</h1>
        <p className="text-ink-dim">
          Sıfırlama bağlantısını <strong>{email}</strong> adresine gönderdik.
        </p>
        <Link href="/login" className="block mt-6 text-primary hover:underline">
          ← Girişe dön
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Şifremi unuttum</h1>
      <p className="text-ink-dim mb-8">E-postanı gir, sıfırlama bağlantısı gönderelim.</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label="E-posta"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        {err && <div className="text-sm text-danger">{err}</div>}
        <Button type="submit" loading={fp.isPending} fullWidth size="lg">
          Sıfırlama Bağlantısı Gönder
        </Button>
      </form>
      <Link href="/login" className="block mt-6 text-sm text-ink-dim hover:text-primary">
        ← Girişe dön
      </Link>
    </div>
  );
}
