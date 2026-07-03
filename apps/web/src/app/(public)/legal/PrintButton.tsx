'use client';

/** Yasal belgeyi yazdır / PDF olarak kaydet. Yazdırmada gizlenir (print:hidden). */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-border-soft bg-white text-sm text-ink-mid hover:text-primary hover:border-primary/40 transition-colors print:hidden"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 9V2h12v7" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <rect x="6" y="14" width="12" height="8" rx="1" />
      </svg>
      Yazdır / PDF
    </button>
  );
}
