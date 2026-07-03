import { LegalNav } from './LegalNav';
import { PrintButton } from './PrintButton';
import { LEGAL } from '@/lib/legal-info';

/**
 * Yasal sayfa düzeni — içerik "A4 belge / sözleşme kağıdı" gibi görünür:
 * gri zemin üzerinde ortalanmış beyaz sayfa, sözleşme tipografisi, yazdır/PDF.
 * Kayıt formundaki onay bağlantıları bu sayfaları YENİ SEKMEDE açar (popup yerine).
 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-surface-low print:bg-white">
      <div className="max-w-container mx-auto px-4 sm:px-6 py-8 sm:py-12 print:p-0">
        {/* Üst araç çubuğu: sayfalar arası gezinme + yazdır (yazdırmada gizli) */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
          <LegalNav />
          <PrintButton />
        </div>

        {/* A4 kağıt — beyaz sayfa, ince kenarlık + gölge, bol iç boşluk */}
        <article
          className="
            mx-auto w-full max-w-[820px] bg-white rounded-lg border border-border-soft shadow-lift
            px-6 sm:px-12 lg:px-16 py-10 sm:py-14
            print:max-w-none print:border-0 print:shadow-none print:rounded-none print:px-0 print:py-0
            [&_h1]:text-2xl [&_h1]:sm:text-3xl [&_h1]:font-extrabold [&_h1]:tracking-tight [&_h1]:mb-2
            [&_h2]:text-lg [&_h2]:sm:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:mt-9 [&_h2]:mb-3 [&_h2]:scroll-mt-24
            [&_h3]:text-base [&_h3]:font-bold [&_h3]:mt-6 [&_h3]:mb-2
            [&_p]:text-sm [&_p]:text-ink-mid [&_p]:leading-relaxed [&_p]:mb-3
            [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ul]:mb-4 [&_ul]:text-sm [&_ul]:text-ink-mid
            [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1.5 [&_ol]:mb-4 [&_ol]:text-sm [&_ol]:text-ink-mid
            [&_li]:leading-relaxed [&_li>strong]:text-ink
            [&_a]:text-primary [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-2
            [&_strong]:text-ink [&_strong]:font-semibold
            [&_table]:w-full [&_table]:text-sm [&_table]:my-4 [&_table]:border [&_table]:border-border-soft [&_table]:rounded-lg [&_table]:overflow-hidden
            [&_th]:text-left [&_th]:p-2.5 [&_th]:bg-surface-low [&_th]:font-semibold [&_th]:text-ink [&_th]:text-xs
            [&_td]:p-2.5 [&_td]:align-top [&_td]:border-t [&_td]:border-border-soft [&_td]:text-ink-mid [&_td]:text-xs
          "
        >
          {/* Belge başlığı (marka + belge künyesi) */}
          <div className="mb-8 pb-5 border-b border-border-soft flex items-center justify-between gap-4">
            <span className="text-sm font-bold tracking-tight text-ink">{LEGAL.brandName}</span>
            <span className="text-xs text-ink-dim">Son güncelleme: {LEGAL.lastUpdated}</span>
          </div>

          {children}

          <p className="mt-10 pt-6 border-t border-border-soft text-xs text-ink-dim">
            Bu belge {LEGAL.brandName} ({LEGAL.siteUrl}) tarafından yayımlanmıştır · Son güncelleme:{' '}
            {LEGAL.lastUpdated}
          </p>
        </article>
      </div>
    </div>
  );
}
