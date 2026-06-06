'use client';
import Link from 'next/link';

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  error?: string;
  /** İşletme kaydında Mesafeli Satış Sözleşmesi de eklenir. */
  business?: boolean;
}

/**
 * Kayıt formlarında KVKK aydınlatma + sözleşme onay kutusu.
 * Kullanıcıya yasal metinler gösterilmeden hesap oluşturulmamasını sağlar.
 */
export function LegalConsent({ checked, onChange, error, business }: Props) {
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
          <Link href="/legal/privacy" target="_blank" className="text-primary font-medium hover:underline">
            KVKK Aydınlatma Metni
          </Link>
          'ni okudum;{' '}
          <Link href="/legal/terms" target="_blank" className="text-primary font-medium hover:underline">
            Kullanım Koşulları
          </Link>
          'nı
          {business && (
            <>
              {' '}ve{' '}
              <Link href="/legal/distance-sales" target="_blank" className="text-primary font-medium hover:underline">
                Mesafeli Satış Sözleşmesi
              </Link>
              'ni
            </>
          )}
          {' '}kabul ediyorum.
        </span>
      </label>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}
