import Link from 'next/link';
import { RandvyLogo } from '@/components/brand/RandvyLogo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left: form */}
      <div className="flex flex-col p-6 sm:p-10">
        <Link href="/" className="inline-flex w-fit">
          <RandvyLogo />
        </Link>
        <div className="flex-1 flex items-center justify-center py-10">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </div>
      {/* Right: visual */}
      <div className="hidden lg:block bg-gradient-to-br from-primary via-primary-600 to-primary-800 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 [background-image:radial-gradient(circle_at_20%_20%,white_1px,transparent_1px)] [background-size:24px_24px]" />
        <div className="relative h-full flex items-end p-12 text-white">
          <div>
            <h2 className="text-3xl font-bold leading-tight mb-3">
              Bir tıkla randevu.
            </h2>
            <p className="text-white/80 max-w-md">
              Türkiye'nin yeni nesil randevu platformu. Binlerce işletme, anlık onay, sıfır karmaşa.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
