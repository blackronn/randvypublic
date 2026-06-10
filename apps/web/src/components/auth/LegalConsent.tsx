'use client';
import { useEffect, useState } from 'react';

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  error?: string;
  /** İşletme kaydında Mesafeli Satış Sözleşmesi de eklenir. */
  business?: boolean;
}

const DOCS = {
  privacy: { href: '/legal/privacy', title: 'KVKK Aydınlatma Metni' },
  terms: { href: '/legal/terms', title: 'Kullanım Koşulları' },
  distance: { href: '/legal/distance-sales', title: 'Mesafeli Satış Sözleşmesi' },
} as const;

type DocKey = keyof typeof DOCS;

/**
 * Kayıt formlarında KVKK aydınlatma + sözleşme onay kutusu.
 * Yasal metinler sayfadan ayrılmadan POP-UP (modal) içinde açılır — UX için.
 */
export function LegalConsent({ checked, onChange, error, business }: Props) {
  const [doc, setDoc] = useState<DocKey | null>(null);
  const open = doc ? DOCS[doc] : null;

  // Modal açıkken arka planı kilitle + ESC ile kapat
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDoc(null);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // type=button + preventDefault → label'in checkbox'ı toggle etmesini engelle
  const linkBtn = (key: DocKey, label: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDoc(key);
      }}
      className="text-primary font-medium hover:underline"
    >
      {label}
    </button>
  );

  return (
    <div>
      <label className="flex items-start gap-2.5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-2 border-border-soft accent-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <span className="text-xs text-ink-mid leading-relaxed">
          {linkBtn('privacy', 'KVKK Aydınlatma Metni')}
          &apos;ni okudum;{' '}
          {linkBtn('terms', 'Kullanım Koşulları')}
          &apos;nı
          {business && (
            <>
              {' '}ve {linkBtn('distance', 'Mesafeli Satış Sözleşmesi')}&apos;ni
            </>
          )}
          {' '}kabul ediyorum.
        </span>
      </label>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-black/40 motion-safe:animate-fade-in"
          onClick={() => setDoc(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-2xl h-[85vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-border-soft shrink-0">
              <span className="font-semibold text-ink">{open.title}</span>
              <button
                type="button"
                onClick={() => setDoc(null)}
                aria-label="Kapat"
                className="h-9 w-9 grid place-items-center rounded-lg text-ink-dim hover:bg-surface-low"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <iframe src={open.href} title={open.title} className="flex-1 w-full border-0" />
          </div>
        </div>
      )}
    </div>
  );
}
