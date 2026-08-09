'use client';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Smartphone, Users } from '@/components/icons';
import { LEGAL } from '@/lib/legal-info';

export function AboutContent() {
  const { t } = useTranslation('about');
  const cards = [
    { icon: Users, title: t('customerTitle'), text: t('customerText') },
    { icon: Smartphone, title: t('businessTitle'), text: t('businessText') },
    { icon: BadgeCheck, title: t('trustTitle'), text: t('trustText') },
  ];
  return (
    <div className="bg-surface-low">
      <div className="max-w-container mx-auto px-4 py-10 sm:px-6 sm:py-14">
        <div className="max-w-4xl space-y-6">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-primary">{t('eyebrow')}</p>
            <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">{t('title', { brand: LEGAL.brandName })}</h1>
            <p className="max-w-3xl text-base leading-relaxed text-ink-mid sm:text-lg">{t('intro')}</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {cards.map(({ icon: Icon, title, text }) => (
              <article key={title} className="space-y-3 rounded-2xl border border-border-soft bg-surface-card p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-50"><Icon size={18} className="text-primary" /></div>
                <div><h2 className="text-base font-semibold text-ink">{title}</h2><p className="mt-2 text-sm leading-relaxed text-ink-mid">{text}</p></div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
