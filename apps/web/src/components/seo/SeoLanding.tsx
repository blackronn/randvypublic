import Link from 'next/link';
import { MapPin, ChevronRight } from '@/components/icons';
import { BusinessCard } from '@/components/business/BusinessCard';
import type { BusinessListItem } from '@/types';

export interface SeoLinkSection {
  title: string;
  links: { label: string; href: string }[];
}

/**
 * Programatik landing (şehir/kategori/ilçe) için paylaşılan SUNUCU görünümü.
 * Tüm linkler gerçek <a> (Next Link) → taranabilir iç linkleme.
 */
export function SeoLanding({
  breadcrumb,
  h1,
  subtitle,
  ctaHref,
  ctaLabel,
  businesses,
  emptyText,
  sections,
  faqs,
  localText,
}: {
  breadcrumb: { name: string; href: string }[];
  h1: string;
  subtitle: string;
  ctaHref?: string;
  ctaLabel?: string;
  businesses: BusinessListItem[];
  emptyText?: string;
  sections?: SeoLinkSection[];
  faqs?: { q: string; a: string }[];
  localText?: string;
}) {
  return (
    <div className="max-w-container mx-auto px-4 sm:px-6 py-6">
      {/* Breadcrumb */}
      <nav aria-label="breadcrumb" className="mb-5 flex flex-wrap items-center gap-1 text-xs text-ink-dim">
        {breadcrumb.map((b, i) => (
          <span key={b.href} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={12} className="text-ink-dim/60" />}
            {i < breadcrumb.length - 1 ? (
              <Link href={b.href} className="hover:text-primary">{b.name}</Link>
            ) : (
              <span className="text-ink-mid font-medium">{b.name}</span>
            )}
          </span>
        ))}
      </nav>

      {/* Başlık */}
      <header className="mb-7">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink leading-tight">{h1}</h1>
        <p className="mt-2 text-sm sm:text-base text-ink-mid max-w-2xl">{subtitle}</p>
        {ctaHref && ctaLabel && (
          <Link
            href={ctaHref}
            className="mt-4 inline-flex items-center gap-1.5 h-11 px-5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-colors"
          >
            {ctaLabel}
          </Link>
        )}
      </header>

      {/* İşletme grid */}
      {businesses.length > 0 ? (
        <section className="mb-12">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {businesses.map((b) => (
              <BusinessCard key={b.id} business={b} />
            ))}
          </div>
        </section>
      ) : (
        <section className="mb-12 rounded-2xl border border-border-soft bg-white p-8 text-center">
          <MapPin size={28} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-mid">
            {emptyText ?? 'Bu bölgede henüz işletme yok. Yakında eklenecek.'}
          </p>
          <Link href="/search" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
            Tüm işletmeleri keşfet →
          </Link>
        </section>
      )}

      {/* Lokal özgün metin (thin-content koruması) */}
      {localText && (
        <section className="mb-12 max-w-3xl">
          <p className="text-sm text-ink-mid leading-relaxed whitespace-pre-line">{localText}</p>
        </section>
      )}

      {/* İç link blokları (şehir/ilçe/kategori matrisi) */}
      {sections?.map((s) =>
        s.links.length === 0 ? null : (
          <section key={s.title} className="mb-10">
            <h2 className="text-base font-semibold text-ink mb-3">{s.title}</h2>
            <div className="flex flex-wrap gap-2">
              {s.links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className="inline-flex items-center h-9 px-3.5 rounded-full border border-border-soft bg-white text-sm text-ink-mid hover:border-primary/40 hover:text-primary transition-colors"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </section>
        ),
      )}

      {/* SSS */}
      {faqs && faqs.length > 0 && (
        <section className="mb-6 max-w-3xl">
          <h2 className="text-lg font-bold text-ink mb-4">Sıkça Sorulan Sorular</h2>
          <div className="space-y-3">
            {faqs.map((f) => (
              <details key={f.q} className="group rounded-xl border border-border-soft bg-white p-4">
                <summary className="cursor-pointer list-none flex items-center justify-between text-sm font-semibold text-ink">
                  {f.q}
                  <ChevronRight size={16} className="text-ink-dim transition-transform group-open:rotate-90" />
                </summary>
                <p className="mt-2 text-sm text-ink-mid leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
