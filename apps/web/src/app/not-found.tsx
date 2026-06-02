import Link from 'next/link';
import { Button } from '@/components/ui/Button';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      <h1 className="text-7xl font-bold text-primary">404</h1>
      <p className="text-xl mt-2 mb-6 text-ink-dim">Aradığın sayfayı bulamadık.</p>
      <Link href="/"><Button>Ana sayfaya dön</Button></Link>
    </div>
  );
}
