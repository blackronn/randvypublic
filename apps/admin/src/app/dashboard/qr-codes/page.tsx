'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { Download, ImageIcon, Plus, QrCode as QrIcon, Star, Trash2, X } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';
import { downloadPoster, renderPosterDataUrl, type PosterVariant } from '@/lib/poster';

// Baskıya giden kalıcı adres — QR'lar basıldıktan sonra DEĞİŞTİRİLEMEZ.
const QR_BASE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://randvy.com';

interface QrRow {
  id: string;
  code: string;
  businessId: string | null;
  scanCount: number;
  lastScanAt: string | null;
  assignedAt: string | null;
  business: { id: string; name: string; slug: string; googleReviewUrl: string | null } | null;
}

interface BusinessOption {
  id: string;
  name: string;
}

function qrUrl(code: string): string {
  return `${QR_BASE}/q/${code}`;
}

function reviewQrUrl(code: string): string {
  return `${QR_BASE}/q/${code}/puanla`;
}

/** Küçük QR önizlemesi (tabloda). */
function QrPreview({ code }: { code: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    void QRCode.toDataURL(qrUrl(code), { width: 96, margin: 1 }).then(setSrc);
  }, [code]);
  if (!src) return <div className="h-12 w-12 rounded bg-slate-100" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`QR ${code}`} className="h-12 w-12" />;
}

/** Baskı kalitesinde (1024px) çıplak QR PNG indir. */
async function downloadQr(code: string) {
  const dataUrl = await QRCode.toDataURL(qrUrl(code), { width: 1024, margin: 2 });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `randvy-qr-${code}.png`;
  a.click();
}

/** Afiş modalı — tek/çift QR önizleme + indirme + Google yorum linki. */
function PosterModal({ row, onClose }: { row: QrRow; onClose: () => void }) {
  const qc = useQueryClient();
  const savedUrl = row.business?.googleReviewUrl ?? null;
  const [variant, setVariant] = useState<PosterVariant>(savedUrl ? 'double' : 'single');
  const [preview, setPreview] = useState<string | null>(null);
  const [reviewInput, setReviewInput] = useState(savedUrl ?? '');
  const [downloading, setDownloading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Kaydedilen link yoksa çift varyant seçili kalamaz
  const effectiveVariant: PosterVariant = variant === 'double' && !savedUrl ? 'single' : variant;

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    void renderPosterDataUrl({
      variant: effectiveVariant,
      bookingUrl: qrUrl(row.code),
      reviewUrl: reviewQrUrl(row.code),
    })
      .then((url) => {
        if (!cancelled) setPreview(url);
      })
      .catch(() => {
        if (!cancelled) setErr('Önizleme oluşturulamadı');
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveVariant, row.code]);

  const saveReviewUrl = useMutation({
    mutationFn: async (url: string | null) => {
      await api.put(`/api/admin/qr-codes/${row.code}/review-url`, { googleReviewUrl: url });
    },
    onSuccess: () => {
      setErr(null);
      void qc.invalidateQueries({ queryKey: ['admin-qr-codes'] });
    },
    onError: (e: unknown) => {
      setErr(
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Link kaydedilemedi',
      );
    },
  });

  const handleDownload = async () => {
    setDownloading(true);
    setErr(null);
    try {
      await downloadPoster(row.code, {
        variant: effectiveVariant,
        bookingUrl: qrUrl(row.code),
        reviewUrl: reviewQrUrl(row.code),
      });
    } catch {
      setErr('Afiş indirilemedi');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-800">Afiş — QR {row.code}</h2>
            <p className="text-sm text-slate-500">
              {row.business ? row.business.name : 'İşletme atanmadı (QR "yakında"ya gider)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        {/* Varyant seçimi */}
        <div className="mb-4 flex gap-2">
          <button
            type="button"
            onClick={() => setVariant('single')}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
              effectiveVariant === 'single'
                ? 'border-primary bg-primary/5 text-primary'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Tek QR (randevu)
          </button>
          <button
            type="button"
            onClick={() => setVariant('double')}
            disabled={!savedUrl}
            title={savedUrl ? undefined : 'Önce Google yorum linkini kaydedin'}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
              effectiveVariant === 'double'
                ? 'border-primary bg-primary/5 text-primary'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Çift QR (randevu + yorum)
          </button>
        </div>

        {/* Google yorum linki */}
        <div className="mb-4 rounded-xl border bg-slate-50 p-3">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Star size={13} className="text-amber-500" />
            Google yorum linki (afişteki 2. QR&apos;ın hedefi)
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={reviewInput}
              onChange={(e) => setReviewInput(e.target.value)}
              placeholder="https://g.page/r/.../review"
              disabled={!row.businessId}
              className="w-full rounded-lg border px-3 py-2 text-sm disabled:bg-slate-100"
            />
            <button
              type="button"
              disabled={!row.businessId || saveReviewUrl.isPending}
              onClick={() => saveReviewUrl.mutate(reviewInput.trim() || null)}
              className="shrink-0 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saveReviewUrl.isPending ? '...' : 'Kaydet'}
            </button>
          </div>
          {!row.businessId && (
            <p className="mt-1.5 text-xs text-slate-400">
              Link girebilmek için önce QR&apos;a işletme atayın.
            </p>
          )}
          {savedUrl && (
            <p className="mt-1.5 break-all text-xs text-emerald-600">Kayıtlı: {savedUrl}</p>
          )}
        </div>

        {err && <p className="mb-3 text-sm font-medium text-red-600">{err}</p>}

        {/* Önizleme */}
        <div className="mb-4 overflow-hidden rounded-xl border bg-slate-100">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Afiş önizleme" className="w-full" />
          ) : (
            <div className="flex aspect-square items-center justify-center text-sm text-slate-400">
              Önizleme hazırlanıyor...
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={downloading || !preview}
          onClick={() => void handleDownload()}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Download size={16} />
          {downloading
            ? 'Hazırlanıyor...'
            : `Afişi indir (${effectiveVariant === 'single' ? 'tek' : 'çift'} QR, 2160px)`}
        </button>
      </div>
    </div>
  );
}

export default function QrCodesPage() {
  const qc = useQueryClient();
  const [count, setCount] = useState('50');
  const [msg, setMsg] = useState<string | null>(null);
  const [posterRow, setPosterRow] = useState<QrRow | null>(null);

  const { data: qrCodes, isLoading } = useQuery({
    queryKey: ['admin-qr-codes'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<QrRow[]>>('/api/admin/qr-codes');
      return res.data;
    },
  });

  // Atama dropdown'ı için işletme listesi (isme göre)
  const { data: businesses } = useQuery({
    queryKey: ['admin-businesses-for-qr'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<{ items: BusinessOption[] }>>(
        '/api/admin/businesses?limit=100',
      );
      return res.data.items;
    },
  });

  const batchMutation = useMutation({
    mutationFn: async () => {
      const { data: res } = await api.post<ApiSuccess<{ codes: string[] }>>(
        '/api/admin/qr-codes/batch',
        { count: Number(count) },
      );
      return res.data.codes;
    },
    onSuccess: (codes) => {
      setMsg(`${codes.length} QR üretildi (${codes[0]} – ${codes[codes.length - 1]})`);
      void qc.invalidateQueries({ queryKey: ['admin-qr-codes'] });
    },
    onError: (err: unknown) => {
      setMsg(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'QR üretilemedi',
      );
    },
  });

  const assignMutation = useMutation({
    mutationFn: async ({ code, businessId }: { code: string; businessId: string | null }) => {
      await api.put(`/api/admin/qr-codes/${code}`, { businessId });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-qr-codes'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (code: string) => {
      await api.delete(`/api/admin/qr-codes/${code}`);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-qr-codes'] }),
  });

  const handleDelete = (code: string, scanCount: number) => {
    if (
      !window.confirm(
        `QR ${code} kalıcı silinecek (${scanCount} okutma logu dahil). Bu kod BASILDIYSA silme — okutan "yakında" sayfasına düşer ve kodu geri getiremezsin. Emin misin?`,
      )
    )
      return;
    deleteMutation.mutate(code);
  };

  const rows = qrCodes ?? [];
  const assigned = rows.filter((r) => r.businessId).length;

  // Modal açıkken satır verisi tazelenirse (link kaydı) modala yansıt
  const activePosterRow = posterRow ? (rows.find((r) => r.id === posterRow.id) ?? posterRow) : null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <Header
          title="QR Kodlar"
          subtitle={`${rows.length} QR · ${assigned} atanmış · ${rows.length - assigned} boşta`}
        />
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={500}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="w-20 rounded-lg border px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={batchMutation.isPending}
            onClick={() => batchMutation.mutate()}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            <Plus size={16} />
            {batchMutation.isPending ? 'Üretiliyor...' : 'QR Üret'}
          </button>
        </div>
      </div>

      <p className="mb-4 text-sm text-slate-500">
        QR'lar <code className="rounded bg-slate-100 px-1">{QR_BASE}/q/&#123;kod&#125;</code> adresine
        basılır. Atanmamış QR okutulursa "yakında" sayfasına gider; sahada işletme bağlayınca aynı QR
        işletmenin randevu sayfasına yönlenir. Afişteki 2. QR{' '}
        <code className="rounded bg-slate-100 px-1">/q/&#123;kod&#125;/puanla</code> adresine basılır ve
        işletmenin Google yorum linkine yönlenir. <strong>Baskıdan sonra domain değişemez.</strong>
      </p>
      {msg && <p className="mb-4 text-sm font-medium text-emerald-600">{msg}</p>}

      {isLoading ? (
        <p className="text-slate-400">Yükleniyor...</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border bg-white p-10 text-center text-slate-400">
          <QrIcon className="mx-auto mb-3" size={32} />
          Henüz QR üretilmedi — yukarıdan toplu üretebilirsin.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3">Kod</th>
                <th className="px-4 py-3">QR</th>
                <th className="px-4 py-3">Atanan işletme</th>
                <th className="px-4 py-3">Okutma</th>
                <th className="px-4 py-3">Son okutma</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold text-slate-800">{r.code}</p>
                    <p className="text-xs text-slate-400">/q/{r.code}</p>
                  </td>
                  <td className="px-4 py-3">
                    <QrPreview code={r.code} />
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={r.businessId ?? ''}
                      onChange={(e) =>
                        assignMutation.mutate({ code: r.code, businessId: e.target.value || null })
                      }
                      className={`w-full max-w-xs rounded-lg border px-2 py-1.5 text-sm ${
                        r.businessId ? 'text-slate-800' : 'text-slate-400'
                      }`}
                    >
                      <option value="">— boşta (yakında sayfası) —</option>
                      {(businesses ?? []).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {r.business?.googleReviewUrl && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-amber-600">
                        <Star size={11} />
                        Google yorum linki kayıtlı
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-600">{r.scanCount}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {r.lastScanAt ? new Date(r.lastScanAt).toLocaleString('tr-TR') : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPosterRow(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                        title="Afiş indir (tek veya çift QR)"
                      >
                        <ImageIcon size={13} />
                        Afiş
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadQr(r.code)}
                        className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        title="Çıplak QR PNG indir (1024px)"
                      >
                        <Download size={13} />
                        PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r.code, r.scanCount)}
                        className="inline-flex items-center rounded-lg border border-red-200 p-1.5 text-red-500 hover:bg-red-50"
                        title="QR kodu kalıcı sil"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activePosterRow && (
        <PosterModal
          key={activePosterRow.id}
          row={activePosterRow}
          onClose={() => setPosterRow(null)}
        />
      )}
    </div>
  );
}
