'use client';

import { useEffect } from 'react';
import { hasSessionMarker } from '@/lib/auth-storage';

export default function IyzicoPaymentReturnPage() {
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const targetParams = new URLSearchParams();
    const attemptId = searchParams.get('attempt_id');
    const paymentStatus = searchParams.get('payment_status');

    if (attemptId) targetParams.set('attempt_id', attemptId);
    if (paymentStatus) targetParams.set('payment_status', paymentStatus);

    const subscriptionTarget = `/business-panel/subscription${
      targetParams.size > 0 ? `?${targetParams.toString()}` : ''
    }`;

    if (!hasSessionMarker()) {
      window.location.replace(`/login?redirect=${encodeURIComponent(subscriptionTarget)}`);
      return;
    }

    window.location.replace(subscriptionTarget);
  }, []);

  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="text-center">
        <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
        <h1 className="text-lg font-semibold text-ink">Ödeme sonucu kontrol ediliyor</h1>
        <p className="mt-2 text-sm text-ink-dim">Abonelik sayfasına yönlendiriliyorsunuz…</p>
      </div>
    </main>
  );
}
