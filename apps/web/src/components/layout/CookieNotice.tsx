'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

/**
 * Çerez bilgilendirme şeridi.
 *
 * NOT: Site yalnızca oturum/giriş için ZORUNLU (işlevsel) çerez kullanır;
 * analytics/reklam/takip çerezi YOKTUR. Bu nedenle bu bir "açık rıza (opt-in)"
 * paneli değil, KVKK/ePrivacy uyumu için bir BİLGİLENDİRME şerididir.
 * Reklam/analytics eklenirse burası gerçek opt-in (Kabul Et / Reddet) yapısına
 * dönüştürülmelidir.
 */
const STORAGE_KEY = 'randvy_cookie_notice_v1';

export function CookieNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setVisible(true);
    } catch {
      /* localStorage erişilemiyorsa şeridi gösterme */
    }
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* yoksay */
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="fixed bottom-0 inset-x-0 z-50 px-3 pb-3 sm:px-4 sm:pb-4 pointer-events-none print:hidden">
      <div className="pointer-events-auto max-w-container mx-auto bg-white border border-border-soft shadow-lift rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
        <p className="text-sm text-ink-mid leading-relaxed flex-1">
          Bu sitede oturumunuzun açık kalması için yalnızca{' '}
          <strong className="text-ink font-semibold">zorunlu çerezler</strong> kullanılır.
          Reklam veya takip çerezi kullanmıyoruz. Ayrıntı için{' '}
          <Link href="/legal/cookies" className="text-primary font-medium underline underline-offset-2">
            Çerez Politikası
          </Link>
          .
        </p>
        <button
          onClick={dismiss}
          className="shrink-0 inline-flex items-center justify-center h-10 px-5 rounded-full bg-primary text-white text-sm font-semibold hover:bg-primary-700 transition-colors active:scale-[0.98]"
        >
          Tamam, anladım
        </button>
      </div>
    </div>
  );
}
