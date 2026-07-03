'use client';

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
 * Yasal metinler POP-UP yerine YENİ SEKMEDE, A4 belge (sözleşme) sayfası olarak açılır.
 * Böylece kullanıcı formdaki bilgilerini kaybetmeden belgeyi tam sayfa okuyabilir.
 */
export function LegalConsent({ checked, onChange, error, business }: Props) {
  // Yeni sekmede aç + checkbox'ın toggle olmasını engelle (label içinde tıklanıyor)
  const docLink = (key: DocKey, label: string) => (
    <a
      href={DOCS[key].href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="text-primary font-medium hover:underline"
    >
      {label}
    </a>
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
          {docLink('privacy', 'KVKK Aydınlatma Metni')}
          &apos;ni okudum;{' '}
          {docLink('terms', 'Kullanım Koşulları')}
          &apos;nı
          {business && (
            <>
              {' '}ve {docLink('distance', 'Mesafeli Satış Sözleşmesi')}&apos;ni
            </>
          )}
          {' '}kabul ediyorum.
        </span>
      </label>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
