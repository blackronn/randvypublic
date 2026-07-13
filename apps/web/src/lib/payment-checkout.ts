export interface PaymentCapabilities {
  oneTime: boolean;
  recurring: boolean;
}

export function canUseRecurring(capabilities: PaymentCapabilities | null | undefined) {
  return Boolean(capabilities?.recurring);
}

export function parsePaymentReturn(search: string): {
  attemptId: string;
  status: 'paid' | 'pending' | 'failed';
} | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const attemptId = params.get('attempt_id')?.trim();
  const status = params.get('payment_status');

  if (!attemptId) return null;
  if (status !== 'paid' && status !== 'pending' && status !== 'failed') return null;

  return { attemptId, status };
}
