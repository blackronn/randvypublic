'use client';
import Link from 'next/link';
import { LEGAL_PAGES } from '@/lib/legal-info';

// Popüler şehir × kategori aramaları — iç linkleme (SEO) + hızlı erişim.
const POPULAR_SEARCHES: { href: string; label: string }[] = [
  { href: '/kuafor/istanbul', label: 'İstanbul Kuaför' },
  { href: '/erkek-berberi/istanbul', label: 'İstanbul Berber' },
  { href: '/guzellik-merkezi/istanbul', label: 'İstanbul Güzellik Merkezi' },
  { href: '/tirnak-bakimi/istanbul', label: 'İstanbul Tırnak Bakımı' },
  { href: '/masaj-spa/istanbul', label: 'İstanbul Masaj & Spa' },
  { href: '/kuafor/ankara', label: 'Ankara Kuaför' },
  { href: '/erkek-berberi/ankara', label: 'Ankara Berber' },
  { href: '/kuafor/izmir', label: 'İzmir Kuaför' },
  { href: '/guzellik-merkezi/izmir', label: 'İzmir Güzellik Merkezi' },
  { href: '/kuafor/bursa', label: 'Bursa Kuaför' },
];

// Inline SVG'ler — lucide-react'in Instagram/Facebook/Twitter ikonları Next 14
// barrel optimizer ile bozuluyor (undefined dönüyor). Kalıcı çözüm: doğrudan SVG.
function IconWrap({ children }: { children: React.ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}
const IconInstagram = () => (
  <IconWrap>
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </IconWrap>
);
const IconFacebook = () => (
  <IconWrap>
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </IconWrap>
);
const IconTwitter = () => (
  <IconWrap>
    <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
  </IconWrap>
);

// Sosyal medya — URL'leri doldur, ikon görünür + çalışır olur. Boş kalırsa o ikon gizlenir.
const SOCIAL = [
  { label: 'Instagram', url: '', Icon: IconInstagram },
  { label: 'Facebook', url: '', Icon: IconFacebook },
  { label: 'Twitter', url: '', Icon: IconTwitter },
];

export function Footer() {
  return (
    <footer className="border-t border-border-soft bg-white mt-20">
      <div className="max-w-container mx-auto px-4 sm:px-6 py-12 grid grid-cols-2 sm:grid-cols-4 gap-8">
        <div className="col-span-2 sm:col-span-1">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[9px] bg-primary grid place-items-center">
              <svg
                viewBox="0 0 100 100"
                className="w-[58%] h-[58%]"
                fill="none"
                stroke="white"
                strokeWidth={13}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 54 L40 78 L84 22" />
              </svg>
            </span>
            <span className="font-extrabold text-lg tracking-tight">
              <span className="text-ink">rand</span>
              <span className="text-primary">vy</span>
            </span>
          </Link>
          <p className="mt-3 text-sm text-ink-dim">
            Türkiye'nin yeni nesil randevu platformu.
          </p>
          {SOCIAL.some((s) => s.url) && (
            <div className="mt-4 flex gap-3 text-ink-dim">
              {SOCIAL.filter((s) => s.url).map((s) => (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary"
                  aria-label={s.label}
                >
                  <s.Icon />
                </a>
              ))}
            </div>
          )}
        </div>

        <FooterCol title="Keşfet" links={[
          { href: '/search', label: 'İşletme Bul' },
          { href: '/categories', label: 'Kategoriler' },
          { href: '/cities', label: 'Şehirler' },
        ]} />
        <FooterCol title="İşletmeler" links={[
          { href: '/for-business', label: 'İşletmen mi var?' },
          { href: '/register-business', label: 'İşletme Kaydı' },
          { href: '/for-business', label: 'Fiyatlandırma' },
        ]} />
        <FooterCol title="Yasal" links={[...LEGAL_PAGES]} />
      </div>

      {/* Popüler aramalar — şehir × kategori iç linkleme */}
      <div className="border-t border-border-soft">
        <div className="max-w-container mx-auto px-4 sm:px-6 py-6">
          <p className="text-[11px] font-semibold text-ink-dim uppercase tracking-wide mb-3">
            Popüler Aramalar
          </p>
          <div className="flex flex-wrap gap-2">
            {POPULAR_SEARCHES.map((p) => (
              <Link
                key={p.href + p.label}
                href={p.href}
                className="inline-flex items-center h-8 px-3 rounded-full border border-border-soft text-xs text-ink-mid hover:border-primary/40 hover:text-primary transition-colors"
              >
                {p.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-border-soft py-5">
        <div className="max-w-container mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-dim">
          <p>© {new Date().getFullYear()} Randvy. Tüm hakları saklıdır.</p>
          <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {LEGAL_PAGES.map((p) => (
              <Link key={p.href} href={p.href} className="hover:text-primary">
                {p.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <h4 className="font-semibold mb-3 text-sm">{title}</h4>
      <ul className="space-y-2 text-sm text-ink-dim">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="hover:text-primary">{l.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
