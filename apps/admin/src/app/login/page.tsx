'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, type ApiSuccess } from '@/lib/api';
import { setToken } from '@/lib/auth';

interface LoginResponse {
  user: { role: string; email: string; firstName: string };
  accessToken: string;
  refreshToken: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('admin@appointly.com');
  const [password, setPassword] = useState('Admin123!');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data: body } = await api.post<ApiSuccess<LoginResponse>>('/api/auth/login', {
        email,
        password,
      });
      const data = body.data;
      const allowedRoles = ['ADMIN', 'BUSINESS_OWNER', 'STAFF'];
      if (!allowedRoles.includes(data.user.role)) {
        setError('Giriş yapma yetkiniz bulunmuyor');
        return;
      }
      setToken(data.accessToken);
      // Store user info for role-based UI
      if (typeof window !== 'undefined') {
        localStorage.setItem('appointly_user', JSON.stringify(data.user));
      }
      router.push('/dashboard');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Giriş başarısız';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg border border-slate-100"
      >
        <h1 className="text-2xl font-bold text-slate-900">Appointly Girişi</h1>
        <p className="mt-1 text-sm text-slate-500">İşletme sahibi, personel veya platform yöneticisi</p>

        <label className="mt-6 block text-sm font-medium text-slate-700">E-posta</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          required
        />

        <label className="mt-4 block text-sm font-medium text-slate-700">Şifre</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          required
        />

        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

        <button
          type="submit"
          disabled={loading}
          className="mt-6 w-full appearance-none rounded-lg bg-primary py-3 font-semibold text-white hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: '#6C47FF', color: '#ffffff' }}
        >
          {loading ? 'Giriş yapılıyor...' : 'Giriş Yap'}
        </button>
      </form>
    </main>
  );
}
