import type { Metadata } from 'next';
import Link from 'next/link';
import { RandvyLogo } from '@/components/brand/RandvyLogo';

export const metadata: Metadata = {
  title: 'Bu işletme yakında Randvy\'de! | Randvy',
  description: 'Bu QR kodun sahibi işletme çok yakında Randvy üzerinden online randevu almaya başlıyor.',
  robots: { index: false },
};

// Henüz bir işletmeye atanmamış QR kodların indiği sayfa.
export default function YakindaPage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 py-20 text-center">
      <RandvyLogo size="lg" />
      <h1 className="mt-8 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
        Bu işletme yakında Randvy&apos;de!
      </h1>
      <p className="mt-4 max-w-md text-ink-dim">
        Bu QR kodun sahibi işletme çok yakında online randevu almaya başlıyor.
        O güne kadar çevrendeki diğer işletmelere göz atabilirsin.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/search"
          className="rounded-full bg-primary px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
        >
          İşletmeleri Keşfet
        </Link>
        <Link
          href="/for-business"
          className="rounded-full border border-border-soft px-6 py-3 text-sm font-semibold text-ink transition hover:border-primary/40"
        >
          İşletmeni Randvy&apos;e Taşı
        </Link>
      </div>
    </div>
  );
}
