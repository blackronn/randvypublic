'use client';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Globe } from '@/components/icons';
// Lucide-react'in Instagram/Facebook/Twitter ikonları Next 14 barrel optimizer ile bozuluyor.
const Instagram = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);
const Facebook = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);
const Twitter = (p: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
  </svg>
);
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface Form { instagram: string; facebook: string; twitter: string; tiktok: string; website: string }

// API platform enum'u ↔ form alanı eşlemesi (API { links:[{platform,url}] } bekliyor)
const PLATFORM_TO_FIELD: Record<string, keyof Form> = {
  INSTAGRAM: 'instagram', TIKTOK: 'tiktok', FACEBOOK: 'facebook', TWITTER: 'twitter', WEBSITE: 'website',
};
const FIELD_TO_PLATFORM: [keyof Form, string][] = [
  ['instagram', 'INSTAGRAM'], ['tiktok', 'TIKTOK'], ['facebook', 'FACEBOOK'], ['twitter', 'TWITTER'], ['website', 'WEBSITE'],
];

export default function SocialMediaPage() {
  const { data: business } = useOwnedBusiness();
  const qc = useQueryClient();
  const [saved, setSaved] = useState(false);
  const { register, reset, handleSubmit, formState: { isSubmitting } } = useForm<Form>();

  const { data } = useQuery({
    queryKey: ['social-links', business?.id],
    queryFn: () =>
      api.get<{ data: { platform: string; url: string }[] }>(`/api/businesses/${business!.id}/social-links`).then(unwrap),
    enabled: !!business,
  });

  useEffect(() => {
    if (!Array.isArray(data)) return;
    const flat: Form = { instagram: '', facebook: '', twitter: '', tiktok: '', website: '' };
    for (const l of data) {
      const field = PLATFORM_TO_FIELD[l.platform];
      if (field) flat[field] = l.url;
    }
    reset(flat);
  }, [data, reset]);

  const onSubmit = async (form: Form) => {
    if (!business) return;
    const links = FIELD_TO_PLATFORM
      .map(([field, platform]) => ({ platform, url: (form[field] ?? '').trim() }))
      .filter((l) => l.url);
    await api.put(`/api/businesses/${business.id}/social-links`, { links });
    await qc.invalidateQueries({ queryKey: ['social-links', business.id] });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="p-6 sm:p-8 max-w-2xl">
      <PanelHeader title="Sosyal Medya" subtitle="Instagram, TikTok, Facebook ve diğer hesaplar" />

      <form onSubmit={handleSubmit(onSubmit)} className="bg-white rounded-xl border border-border-soft p-6 space-y-4">
        <Input label="Instagram" icon={<Instagram width={16} height={16} />} placeholder="@kullaniciadi" {...register('instagram')} />
        <Input label="TikTok" icon={<Globe size={16} />} placeholder="@kullaniciadi" {...register('tiktok')} />
        <Input label="Facebook" icon={<Facebook width={16} height={16} />} {...register('facebook')} />
        <Input label="Twitter / X" icon={<Twitter width={16} height={16} />} {...register('twitter')} />
        <Input label="Web Site" icon={<Globe size={16} />} {...register('website')} />
        <div className="flex items-center justify-end gap-3">
          {saved && <span className="text-sm font-medium text-success">Kaydedildi ✓</span>}
          <Button type="submit" loading={isSubmitting}>Kaydet</Button>
        </div>
      </form>
    </div>
  );
}
