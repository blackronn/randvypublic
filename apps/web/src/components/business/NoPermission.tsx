'use client';
import { Lock } from '@/components/icons';

/**
 * Yetkisiz girisin karsiligi.
 *
 * Sunucu zaten 403 doner; buradaki amac bos tablolar ve donen spinner'lar
 * yerine kullaniciya ne oldugunu soylemek.
 */
export function NoPermission({ note }: { note?: string }) {
  return (
    <div className="p-6 sm:p-8">
      <div className="mx-auto mt-10 max-w-md rounded-xl border border-border-soft bg-white p-8 text-center">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-surface-low text-ink-dim">
          <Lock size={22} />
        </div>
        <p className="font-semibold">Bu bölüm için yetkiniz yok.</p>
        <p className="mt-1.5 text-sm text-ink-dim">
          {note ?? 'Erişmeniz gerekiyorsa işletme sahibinden yetki isteyin.'}
        </p>
      </div>
    </div>
  );
}
