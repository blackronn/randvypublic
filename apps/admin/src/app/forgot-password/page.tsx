'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post('/api/auth/forgot-password', { email });
      setSent(true);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Bir hata oluştu';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-100 bg-white p-8 shadow-lg">

        {sent ? (
          <div className="text-center py-4">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <span className="text-3xl">📬</span>
            </div>
            <h2 className="text-xl font-bold text-slate-800 mb-2">E-posta gönderildi</h2>
            <p className="text-sm text-slate-500 mb-6 leading-relaxed">
              <span className="font-medium text-slate-700">{email}</span> adresine şifre sıfırlama bağlantısı gönderdik.
              Gelen kutunu ve spam klasörünü kontrol et.
            </p>
            <a href="/login" className="text-sm text-primary font-medium hover:underline">
              ← Giriş sayfasına dön
            </a>
          </div>
        ) : (
          <>
            <a href="/login" className="text-sm text-slate-400 hover:text-slate-600 flex items-center gap-1 mb-6">
              ← Geri
            </a>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">Şifremi Unuttum</h1>
            <p className="text-sm text-slate-500 mb-6">
              Kayıtlı e-posta adresini gir, sıfırlama bağlantısı gönderelim.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">E-posta</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@email.com"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {error && <p className="text-sm text-red-600">{error}</p>}

              <button
                type="submit"
                disabled={loading || !email}
                className="w-full rounded-lg py-3 font-semibold text-white disabled:opacity-60 transition-opacity"
                style={{ backgroundColor: '#6C47FF' }}
              >
                {loading ? 'Gönderiliyor...' : 'Sıfırlama Bağlantısı Gönder'}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
