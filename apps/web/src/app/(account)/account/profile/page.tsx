'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { useAuthStore } from '@/stores/auth.store';
import { useChangePassword, useConfirmEmailChange, useRequestEmailChange, useUpdateMe } from '@/hooks/useAuth';

const schema = z.object({
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  phone: z.string().optional(),
});
type FormData = z.infer<typeof schema>;

export default function ProfilePage(): React.JSX.Element | null {
  const { user } = useAuthStore();
  const update = useUpdateMe();
  const changePassword = useChangePassword();
  const requestEmailChange = useRequestEmailChange();
  const confirmEmailChange = useConfirmEmailChange();
  const [saved, setSaved] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailTarget, setEmailTarget] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [emailForm, setEmailForm] = useState({ newEmail: '', currentPassword: '', code: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      phone: user?.phone ?? '',
    },
  });

  if (!user) return null;

  const onSubmit = async (data: FormData) => {
    await update.mutateAsync(data);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const submitEmailRequest = async () => {
    setEmailError(null);
    try {
      const result = await requestEmailChange.mutateAsync({
        newEmail: emailForm.newEmail,
        currentPassword: emailForm.currentPassword,
      });
      setEmailTarget(result.newEmail);
    } catch (error: any) {
      setEmailError(error?.response?.data?.message ?? 'Kod gönderilemedi');
    }
  };

  const submitEmailConfirm = async () => {
    setEmailError(null);
    try {
      await confirmEmailChange.mutateAsync({ token: emailForm.code });
      setEmailTarget(null);
      setEmailForm({ newEmail: '', currentPassword: '', code: '' });
    } catch (error: any) {
      setEmailError(error?.response?.data?.message ?? 'E-posta güncellenemedi');
    }
  };

  const submitPassword = async () => {
    setPasswordError(null);
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('Yeni şifreler eşleşmiyor');
      return;
    }
    try {
      await changePassword.mutateAsync({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordSaved(true);
      setTimeout(() => setPasswordSaved(false), 2000);
    } catch (error: any) {
      setPasswordError(error?.response?.data?.message ?? 'Şifre güncellenemedi');
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Profilim</h1>

      <div className="bg-white rounded-xl border border-border-soft p-6">
        <div className="flex items-center gap-4 pb-6 border-b border-border-soft mb-6">
          <Avatar src={user.avatarUrl} name={`${user.firstName} ${user.lastName}`} size={72} />
          <div>
            <p className="font-semibold text-lg">{user.firstName} {user.lastName}</p>
            <p className="text-sm text-ink-dim">{user.email}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-w-md">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Ad" {...register('firstName')} error={errors.firstName?.message} />
            <Input label="Soyad" {...register('lastName')} error={errors.lastName?.message} />
          </div>
          <Input label="Telefon" {...register('phone')} />
          <Input label="E-posta" value={user.email} disabled />
          <div className="flex items-center gap-3">
            <Button type="submit" loading={update.isPending}>Kaydet</Button>
            {saved && <span className="text-sm text-success">✓ Kaydedildi</span>}
          </div>
        </form>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mt-6">
        <div className="bg-white rounded-xl border border-border-soft p-6">
          <h2 className="font-semibold mb-1">E-posta Değiştir</h2>
          <p className="text-sm text-ink-dim mb-4">Yeni e-posta doğrulanmadan giriş e-postan değişmez.</p>
          {emailError && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">{emailError}</div>}
          {!emailTarget ? (
            <div className="space-y-3">
              <Input
                label="Yeni e-posta"
                type="email"
                value={emailForm.newEmail}
                onChange={(e) => setEmailForm((v) => ({ ...v, newEmail: e.target.value }))}
              />
              <Input
                label="Mevcut şifre"
                type="password"
                value={emailForm.currentPassword}
                onChange={(e) => setEmailForm((v) => ({ ...v, currentPassword: e.target.value }))}
              />
              <Button type="button" loading={requestEmailChange.isPending} onClick={submitEmailRequest}>Kod Gönder</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-ink-mid"><strong>{emailTarget}</strong> adresine gelen 6 haneli kodu gir.</p>
              <Input
                label="Doğrulama kodu"
                value={emailForm.code}
                maxLength={6}
                onChange={(e) => setEmailForm((v) => ({ ...v, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
              />
              <div className="flex gap-2">
                <Button type="button" loading={confirmEmailChange.isPending} onClick={submitEmailConfirm}>E-postayı Güncelle</Button>
                <Button type="button" variant="ghost" onClick={() => setEmailTarget(null)}>Değiştir</Button>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-border-soft p-6">
          <h2 className="font-semibold mb-1">Şifre Değiştir</h2>
          <p className="text-sm text-ink-dim mb-4">En az 8 karakter, büyük/küçük harf ve rakam kullan.</p>
          {passwordError && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-danger">{passwordError}</div>}
          <div className="space-y-3">
            <Input
              label="Mevcut şifre"
              type="password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm((v) => ({ ...v, currentPassword: e.target.value }))}
            />
            <Input
              label="Yeni şifre"
              type="password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm((v) => ({ ...v, newPassword: e.target.value }))}
            />
            <Input
              label="Yeni şifre tekrar"
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm((v) => ({ ...v, confirmPassword: e.target.value }))}
            />
            <div className="flex items-center gap-3">
              <Button type="button" loading={changePassword.isPending} onClick={submitPassword}>Şifreyi Güncelle</Button>
              {passwordSaved && <span className="text-sm text-success">✓ Güncellendi</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
