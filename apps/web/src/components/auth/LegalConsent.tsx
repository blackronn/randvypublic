'use client';

import { LegalDocumentLink } from '@/components/legal/LegalDocumentLink';

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  error?: string;
  /** İşletme kaydında işletme üyelik sözleşmesi gösterilir. */
  business?: boolean;
}

const DOCS = {
  privacy: { href: '/legal/privacy', title: 'KVKK Aydınlatma Metni' },
  terms: { href: '/legal/terms', title: 'Kullanım Koşulları' },
} as const;

type DocKey = keyof typeof DOCS;

/**
 * Kayıt formlarında KVKK aydınlatma + sözleşme onay kutusu.
 * Yasal metinler form kaybolmadan küçük bir modal içinde açılır.
 */
export function LegalConsent({ checked, onChange, error, business }: Props) {
  const docLink = (key: DocKey, label: string) => (
    <LegalDocumentLink
      href={DOCS[key].href}
      title={DOCS[key].title}
    >
      {label}
    </LegalDocumentLink>
  );

  return (
    <div className="space-y-2.5">
      <p className="text-xs text-ink-mid leading-relaxed">
        Kişisel verilerinizin işlenmesine ilişkin{' '}
        {docLink('privacy', 'KVKK Aydınlatma Metni')}
        &apos;ni inceleyebilirsiniz.
      </p>
      <label className="flex items-start gap-2.5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-2 border-border-soft accent-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <span className="text-xs text-ink-mid leading-relaxed">
          {docLink('terms', business ? 'İşletme Üyelik Sözleşmesi' : 'Kullanım Koşulları')}
          &apos;nı okudum ve kabul ediyorum.
        </span>
      </label>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
