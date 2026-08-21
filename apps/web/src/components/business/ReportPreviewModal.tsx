'use client';
import { useEffect, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@/components/icons';
import { api } from '@/lib/api';
import { formatPrice } from '@/lib/utils';

/**
 * Gelir raporu onizleme: ekrandaki rapor verisini tablo halinde gosterir ve
 * uc eylem sunar — Excel indir (xlsx ucu), Yazdir (yalnizca bu alan), Paylas.
 *
 * Ortak Modal bilesenini kullanmiyor: o bilesen overlay'i fixed + overflow
 * tutuyor, yazdirmada icerik tek sayfaya kirpiliyor. Burada @media print ile
 * overlay statik hale getirilip sayfanin geri kalani gizleniyor.
 *
 * Modal createPortal ile document.body'ye tasinir: isletme paneli layout'unun
 * (sidebar + sayfa) icinde kalsaydi yazdirma kurali o sarmalayiciyi
 * gizleyemez, sol menu ve sayfanin kendi tablolari da basilirdi.
 */
export interface ReportPreviewStaff {
  staffId: string;
  name: string;
  revenue: number;
  count: number;
  color: string | null;
  uniqueCustomers?: number;
  repeatRate?: number;
  avgTicket?: number;
  avgRating?: number | null;
  reviewCount?: number;
  services?: { serviceId: string; name: string; revenue: number; count: number }[];
}

export interface ReportPreviewData {
  summary: {
    totalRevenue: number;
    totalAppointments: number;
    cancelledAppointments: number;
    avgRevenuePerAppointment: number;
    newCustomers: number;
  };
  dailyRevenue: { date: string; revenue: number }[];
  byService: { serviceId: string; name: string; revenue: number; count: number }[];
  byStaff: ReportPreviewStaff[];
  from: string;
  to: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  data: ReportPreviewData;
}

const PRINT_AREA_ID = 'report-print-area';

/** Sunucudan xlsx'i blob olarak alir; dosya adi Content-Disposition'dan gelir. */
async function fetchXlsx(businessId: string, from: string, to: string): Promise<{ blob: Blob; fileName: string }> {
  const res = await api.get(`/api/businesses/${businessId}/reports/export`, {
    params: { from, to, format: 'xlsx' },
    responseType: 'blob',
  });
  const disposition = String(res.headers['content-disposition'] ?? '');
  const match = disposition.match(/filename="([^"]+)"/);
  return { blob: res.data as Blob, fileName: match?.[1] ?? 'gelir-raporu.xlsx' };
}

function formatDay(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', weekday: 'short' });
}

// Donus tipi acikca yazili: pnpm'deki @types/react kopyasi yuzunden cikarim
// TS2742 veriyor (web'deki bilinen sorun); yeni dosya sayaci buyutmesin.
export function ReportPreviewModal({ open, onClose, businessId, businessName, data }: Props): ReactElement | null {
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // navigator.share dosya destegi yalnizca HTTPS + Chrome/Safari; SSR'da yok.
  const [canShareFiles, setCanShareFiles] = useState(false);
  // Portal hedefi yalnizca tarayicida var; SSR'da document yok.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => setPortalTarget(document.body), []);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    const probe = new File([''], 'probe.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    setCanShareFiles(
      typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [probe] }),
    );
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open || !portalTarget) return null;

  const download = async () => {
    if (busy) return;
    setBusy('download');
    setMessage(null);
    try {
      const { blob, fileName } = await fetchXlsx(businessId, data.from, data.to);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setMessage('Excel dosyası hazırlanamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy('share');
    setMessage(null);
    try {
      const { blob, fileName } = await fetchXlsx(businessId, data.from, data.to);
      const file = new File([blob], fileName, { type: blob.type });
      await navigator.share({ files: [file], title: `${businessName} gelir raporu` });
    } catch (err) {
      // Kullanicinin paylasim penceresini kapatmasi hata degil; sessiz gec.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setMessage('Paylaşım yapılamadı. Dosyayı indirip elle paylaşabilirsiniz.');
    } finally {
      setBusy(null);
    }
  };

  const print = () => window.print();

  const periodLabel = `${data.from} – ${data.to}`;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in print:static print:p-0 print:bg-white print:backdrop-blur-none"
      onClick={onClose}
    >
      {/*
        Yazdirmada yalnizca onizleme alani kalir; iki katmanli koruma:
        1) Portal sayesinde uygulama koku body'nin dogrudan cocugu; :has ile gizlenir.
        2) :has desteklemeyen tarayicilar icin visibility deseni: her sey gorunmez,
           yalnizca print alani ve icindekiler gorunur, alan sayfanin basina alinir.
      */}
      <style>{`
        @media print {
          body > *:not(:has(#${PRINT_AREA_ID})) { display: none !important; }
          body * { visibility: hidden; }
          #${PRINT_AREA_ID}, #${PRINT_AREA_ID} * { visibility: visible; }
          body { overflow: visible !important; }
          #${PRINT_AREA_ID} { position: absolute !important; inset: 0 !important; width: 100% !important; max-height: none !important; overflow: visible !important; box-shadow: none !important; border-radius: 0 !important; max-width: none !important; }
        }
      `}</style>
      <div
        id={PRINT_AREA_ID}
        className="bg-white rounded-2xl shadow-lift w-full max-w-4xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2 p-5 border-b border-border-soft sticky top-0 bg-white z-10 print:hidden">
          <h3 className="font-semibold text-lg flex-1">Rapor Önizleme</h3>
          <button
            onClick={() => void download()}
            disabled={busy !== null}
            className="h-9 px-3 rounded-md bg-primary text-white text-sm font-medium disabled:opacity-50"
          >
            {busy === 'download' ? 'Hazırlanıyor…' : 'Excel indir'}
          </button>
          <button
            onClick={print}
            disabled={busy !== null}
            className="h-9 px-3 rounded-md border border-border-soft text-sm font-medium text-ink-mid hover:text-ink disabled:opacity-50"
          >
            Yazdır
          </button>
          {canShareFiles && (
            <button
              onClick={() => void share()}
              disabled={busy !== null}
              className="h-9 px-3 rounded-md border border-border-soft text-sm font-medium text-ink-mid hover:text-ink disabled:opacity-50"
            >
              {busy === 'share' ? 'Hazırlanıyor…' : 'Paylaş'}
            </button>
          )}
          <button onClick={onClose} className="p-1.5 hover:bg-surface-low rounded-lg" aria-label="Kapat">
            <X size={18} />
          </button>
          {message && <p className="w-full text-sm text-danger">{message}</p>}
        </div>

        <div className="p-5 space-y-6 text-sm">
          <div>
            <h2 className="text-xl font-bold">{businessName} — Gelir Raporu</h2>
            <p className="text-ink-dim">Dönem: {periodLabel}</p>
          </div>

          <PreviewTable
            title="Özet"
            head={['Kalem', 'Değer']}
            rows={[
              ['Toplam gelir', formatPrice(data.summary.totalRevenue)],
              ['Tamamlanan randevu', String(data.summary.totalAppointments)],
              ['İptal edilen randevu', String(data.summary.cancelledAppointments)],
              ['Randevu başına ortalama', formatPrice(data.summary.avgRevenuePerAppointment)],
              ['Yeni müşteri', String(data.summary.newCustomers)],
            ]}
          />

          {data.dailyRevenue.length > 0 && (
            <PreviewTable
              title="Günlük Gelir"
              head={['Tarih', 'Gelir']}
              rows={data.dailyRevenue.map((d) => [formatDay(d.date), formatPrice(d.revenue)])}
            />
          )}

          {data.byService.length > 0 && (
            <PreviewTable
              title="Hizmete Göre"
              head={['Hizmet', 'Adet', 'Gelir']}
              rows={data.byService.map((s) => [s.name, String(s.count), formatPrice(s.revenue)])}
            />
          )}

          {data.byStaff.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">Personele Göre</h4>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[560px]">
                  <thead>
                    <tr className="text-xs text-ink-dim border-b border-border-soft">
                      <th className="text-left py-2 pr-3 font-medium">Personel</th>
                      <th className="text-right py-2 px-3 font-medium">Adet</th>
                      <th className="text-right py-2 px-3 font-medium">Gelir</th>
                      <th className="text-right py-2 px-3 font-medium">Ort. Fiş</th>
                      <th className="text-right py-2 px-3 font-medium">Müşteri</th>
                      <th className="text-right py-2 px-3 font-medium">Tekrar %</th>
                      <th className="text-right py-2 pl-3 font-medium">Puan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byStaff.map((s) => (
                      <StaffRows key={s.staffId} staff={s} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    portalTarget,
  );
}

/** Personel satiri personelin rengiyle boyanir; hizmet kirilimi altina acik tonda girer. */
function StaffRows({ staff }: { staff: ReportPreviewStaff }) {
  const color = staff.color ?? '#6b7280';
  return (
    <>
      <tr className="border-b border-border-soft font-medium" style={{ backgroundColor: `${color}33` }}>
        <td className="py-2 pr-3">
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: color }} />
            {staff.name}
          </span>
        </td>
        <td className="py-2 px-3 text-right">{staff.count}</td>
        <td className="py-2 px-3 text-right font-semibold">{formatPrice(staff.revenue)}</td>
        <td className="py-2 px-3 text-right">{formatPrice(staff.avgTicket ?? 0)}</td>
        <td className="py-2 px-3 text-right">{staff.uniqueCustomers ?? 0}</td>
        <td className="py-2 px-3 text-right">%{staff.repeatRate ?? 0}</td>
        <td className="py-2 pl-3 text-right">{staff.avgRating ? `${staff.avgRating} (${staff.reviewCount})` : '—'}</td>
      </tr>
      {(staff.services ?? []).map((svc) => (
        <tr key={svc.serviceId} className="border-b border-border-soft text-ink-mid" style={{ backgroundColor: `${color}14` }}>
          <td className="py-1.5 pr-3 pl-6">{svc.name}</td>
          <td className="py-1.5 px-3 text-right">{svc.count}</td>
          <td className="py-1.5 px-3 text-right">{formatPrice(svc.revenue)}</td>
          <td colSpan={4} />
        </tr>
      ))}
    </>
  );
}

function PreviewTable({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">{title}</h4>
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-xs text-ink-dim border-b border-border-soft">
            {head.map((h, i) => (
              <th key={h} className={i === 0 ? 'text-left py-2 pr-3 font-medium' : 'text-right py-2 px-3 font-medium'}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, idx) => (
            <tr key={idx} className="border-b border-border-soft last:border-0">
              {r.map((c, i) => (
                <td key={i} className={i === 0 ? 'py-2 pr-3' : 'py-2 px-3 text-right'}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
