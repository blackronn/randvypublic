'use client';
import { AlertTriangle } from '@/components/icons';
import { Button } from '@/components/ui/Button';

/** Panel ekranlarında veri çekilemediğinde gösterilen ortak hata kutusu. */
export function PanelErrorBox({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
      <AlertTriangle size={32} className="mx-auto text-danger mb-3" />
      <p className="text-ink-mid">{message}</p>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-4" onClick={onRetry}>
          Tekrar dene
        </Button>
      )}
    </div>
  );
}
