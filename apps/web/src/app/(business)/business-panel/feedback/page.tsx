'use client';
/**
 * Müşteri Geri Bildirimleri
 *
 * İşletmeye bırakılan yorumlar, yeniden eskiye. Sayfalama ile yüklenir; yüksek
 * yorum sayısında ekran tamamını çekmez.
 *
 * Veri izolasyonu sunucuda: sorgu daima oturumdan doğrulanan işletmeyle sınırlı,
 * istemciden gelen kimlik güvenilir kabul edilmiyor.
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { DatePresetFilter } from '@/components/business/DatePresetFilter';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Rating } from '@/components/ui/Rating';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { DATE_PRESETS, type DatePresetKey, formatDay, presetRange } from '@/lib/panel-finance';

interface Feedback {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  customerName: string;
  staffName: string | null;
  serviceName: string | null;
  ownerReply: string | null;
}

interface FeedbackResponse {
  items: Feedback[];
  total: number;
  hasMore: boolean;
  averageRating: number | null;
}

const PAGE_SIZE = 20;

/** Son 7 gün içinde bırakılan yorumları "yeni" olarak işaretler. */
function isNew(createdAt: string): boolean {
  const days = (Date.now() - new Date(createdAt).getTime()) / 86_400_000;
  return days <= 7;
}

export default function FeedbackPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const businessId = business?.id;

  // Yanit ayri bir anahtar: yorumlari goren herkes yanit yazamaz.
  const canReply = can(PERMISSIONS.REVIEWS_REPLY);

  const [preset, setPreset] = useState<DatePresetKey>('last30');
  const [page, setPage] = useState(0);
  const [replyTarget, setReplyTarget] = useState<Feedback | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replySaving, setReplySaving] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const range = useMemo(() => presetRange(preset), [preset]);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['biz-feedback', businessId, range.from, range.to, page],
    queryFn: () =>
      api
        .get<{ data: FeedbackResponse }>(`/api/businesses/${businessId}/feedback`, {
          params: {
            from: range.from,
            to: range.to,
            limit: PAGE_SIZE,
            offset: page * PAGE_SIZE,
          },
        })
        .then(unwrap),
    enabled: !!businessId,
    placeholderData: (previous) => previous,
  });

  const changePreset = (key: DatePresetKey) => {
    setPreset(key);
    setPage(0);
  };

  const items = data?.items ?? [];
  const rangeLabel = DATE_PRESETS.find((item) => item.key === preset)?.label ?? '';

  const openReply = (item: Feedback) => {
    setReplyTarget(item);
    setReplyText('');
    setReplyError(null);
  };

  const submitReply = async () => {
    const target = replyTarget;
    const text = replyText.trim();
    if (!target || !text || replySaving) return;

    setReplySaving(true);
    setReplyError(null);
    try {
      await api.put(`/api/reviews/${target.id}/reply`, { reply: text });
      setReplyTarget(null);
      setReplyText('');
      await refetch();
    } catch (error) {
      const response = (error as { response?: { data?: { message?: string } } })?.response;
      setReplyError(response?.data?.message ?? 'Yanıt gönderilemedi.');
    } finally {
      setReplySaving(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader
        title="Müşteri Geri Bildirimleri"
        subtitle="İşletmenize bırakılan puan ve yorumlar"
      />

      <DatePresetFilter value={preset} onChange={changePreset} className="mb-5" />

      <div className="bg-white rounded-xl border border-border-soft p-5 mb-5 flex items-center gap-4">
        <div>
          <p className="text-xs text-ink-dim">{rangeLabel} ortalaması</p>
          <p className="text-3xl font-bold mt-1">
            {data?.averageRating != null ? data.averageRating.toFixed(1) : '—'}
          </p>
        </div>
        <div>
          <Rating value={data?.averageRating ?? 0} showValue={false} size={16} />
          <p className="text-xs text-ink-dim mt-1">{data?.total ?? 0} yorum</p>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      ) : isError ? (
        <PanelErrorBox message="Yorumlar yüklenemedi." onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
          Bu tarih aralığında yorum yok.
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <article
                key={item.id}
                className="bg-white rounded-xl border border-border-soft p-4"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <Rating value={item.rating} showValue={false} size={14} />
                  {isNew(item.createdAt) && <Badge variant="primary">YENİ</Badge>}
                  <span className="text-xs text-ink-dim ml-auto">
                    {formatDay(item.createdAt)}
                  </span>
                </div>

                {item.comment ? (
                  <p className="text-sm mt-2 leading-relaxed">{item.comment}</p>
                ) : (
                  <p className="text-xs text-ink-dim mt-2 italic">
                    Yorum yazılmadı, yalnızca puan verildi.
                  </p>
                )}

                <p className="text-xs text-ink-dim mt-2">
                  {item.customerName}
                  {item.serviceName ? ` · ${item.serviceName}` : ''}
                  {item.staffName ? ` · ${item.staffName}` : ''}
                </p>

                {item.ownerReply ? (
                  <div className="mt-3 rounded-lg bg-surface-low p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-dim">
                      Yanıtınız
                    </p>
                    <p className="text-sm mt-1">{item.ownerReply}</p>
                  </div>
                ) : canReply ? (
                  <div className="mt-3">
                    <Button size="sm" variant="outline" onClick={() => openReply(item)}>
                      Yanıtla
                    </Button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>

          {(page > 0 || data?.hasMore) && (
            <div className="flex items-center justify-between gap-3 mt-5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                disabled={page === 0 || isFetching}
              >
                ← Önceki
              </Button>
              <span className="text-xs text-ink-dim">Sayfa {page + 1}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPage((current) => current + 1)}
                disabled={!data?.hasMore || isFetching}
              >
                Sonraki →
              </Button>
            </div>
          )}
        </>
      )}

      <Modal
        open={replyTarget !== null}
        onClose={() => setReplyTarget(null)}
        title="Yoruma yanıt ver"
        size="sm"
      >
        {replyTarget?.comment && (
          <p className="text-sm italic text-ink-dim mb-4 leading-relaxed">
            “{replyTarget.comment}”
          </p>
        )}

        <textarea
          value={replyText}
          onChange={(event) => setReplyText(event.target.value)}
          maxLength={500}
          rows={5}
          placeholder="Yanıtınız müşterilere açık şekilde görünecek."
          className="w-full rounded-lg border border-border-soft p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <div className="flex items-center justify-between mt-1">
          {/* Yanit bir kez verilir; API ikinci denemeyi 409 ile reddediyor. */}
          <span className="text-[11px] text-ink-dim">
            Yanıt gönderildikten sonra değiştirilemez.
          </span>
          <span className="text-[11px] text-ink-dim">{replyText.trim().length}/500</span>
        </div>

        {replyError && <p className="text-sm text-red-600 mt-3">{replyError}</p>}

        <div className="flex justify-end gap-2 mt-5">
          <Button variant="outline" onClick={() => setReplyTarget(null)} disabled={replySaving}>
            Vazgeç
          </Button>
          <Button onClick={() => void submitReply()} disabled={!replyText.trim() || replySaving}>
            {replySaving ? 'Gönderiliyor...' : 'Yanıtı Gönder'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
