'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useChangePassword } from '@/hooks/useAuth';
import { useAuthStore } from '@/stores/auth.store';
import { setToken, setRefreshToken } from '@/lib/auth-storage';
import { api, unwrap } from '@/lib/api';
import { passwordChangeDestination } from '@/lib/post-password-change';
import type { User } from '@/types';

export default function ChangePasswordPage() {
  const router = useRouter();
  const changePassword = useChangePassword();
  const user = useAuthStore((s) => s.user);
  const setAuth = useAuthStore((s) => s.setAuth);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 8 || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/\d/.test(next)) {
      setError('Yeni şifre en az 8 karakter, bir büyük harf, bir küçük harf ve bir rakam içermeli.');
      return;
    }
    if (next !== confirm) {
      setError('Yeni şifreler eşleşmiyor.');
      return;
    }
    try {
      const tokens = await changePassword.mutateAsync({ currentPassword: current, newPassword: next });
      // Taze token'ları her durumda persist et (user null/hidrasyon gecikse bile oturum düşmesin)
      setToken(tokens.accessToken);
      setRefreshToken(tokens.refreshToken);
      const resolvedUser: User =
        user ?? (await api.get<{ data: User }>('/api/auth/me').then(unwrap));
      const updatedUser = { ...resolvedUser, mustChangePassword: false };
      setAuth({
        user: updatedUser,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      });
      router.replace(passwordChangeDestination(updatedUser.role));
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message ?? 'Şifre güncellenemedi.');
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Yeni şifre belirle</h1>
      <p className="text-ink-dim mb-8">Güvenliğin için geçici şifreni değiştirmen gerekiyor.</p>

      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label="Geçici Şifre"
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <Input
          label="Yeni Şifre"
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
        <Input
          label="Yeni Şifre (Tekrar)"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <p className="text-xs text-ink-dim">En az 8 karakter, bir büyük harf, bir küçük harf ve bir rakam.</p>
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-danger rounded-lg text-sm text-danger">{error}</div>
        )}
        <Button type="submit" loading={changePassword.isPending} fullWidth size="lg">
          Şifreyi Güncelle
        </Button>
      </form>
    </div>
  );
}
