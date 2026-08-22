'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type ApiSuccess } from '@/lib/api';

/**
 * ISLETME DEGISIKLIK GECMISI (BusinessAuditLog)
 *
 * "Bu saati kim degistirdi?" sorusunu destek ekibinin tek bakista
 * cevaplamasi icin: tarih, kim (ad + rol rozeti), Turkce islem etiketi,
 * nesne adi ve acilir "once → sonra" farki. Saatler 7 satirlik yan yana
 * tablo; diger nesneler alan bazli liste. Backend zaten yalnizca DEGISEN
 * alanlari yaziyor (saatler haric), o yuzden burada gosterilen her alan
 * degismis demektir.
 */

type ActorRole = 'OWNER' | 'STAFF' | 'ADMIN' | 'SYSTEM';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  entityLabel?: string | null;
  actorRole: ActorRole;
  actorUser?: { id: string; firstName: string; lastName: string; email: string } | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  createdAt: string;
}

interface AuditPage {
  items: AuditRow[];
  nextCursor: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  'hours.update': 'Çalışma saatleri güncellendi',
  'staff_hours.update': 'Personel çalışma saatleri güncellendi',
  'service.create': 'Hizmet eklendi',
  'service.update': 'Hizmet güncellendi',
  'service.deactivate': 'Hizmet pasifleştirildi',
  'service.delete': 'Hizmet kalıcı silindi',
  'service.reorder': 'Hizmet sırası değiştirildi',
  'business.update': 'İşletme bilgileri güncellendi',
  'address.create': 'Adres eklendi',
  'address.update': 'Adres güncellendi',
  'deletion.requested': 'İşletme silme talebi oluşturuldu',
  'deletion.cancelled': 'Silme talebi geri alındı',
  'deletion.approved': 'Silme talebi onaylandı',
  'deletion.rejected': 'Silme talebi reddedildi',
};

const ROLE_LABELS: Record<ActorRole, { label: string; className: string }> = {
  OWNER: { label: 'Sahip', className: 'bg-indigo-50 text-indigo-700' },
  STAFF: { label: 'Personel', className: 'bg-amber-50 text-amber-700' },
  ADMIN: { label: 'Admin', className: 'bg-rose-50 text-rose-700' },
  SYSTEM: { label: 'Sistem', className: 'bg-slate-100 text-slate-600' },
};

const FIELD_LABELS: Record<string, string> = {
  name: 'Ad',
  description: 'Açıklama',
  phone: 'Telefon',
  email: 'E-posta',
  website: 'Web sitesi',
  avatarUrl: 'Logo',
  coverUrl: 'Kapak görseli',
  whatsappConfirmationEnabled: 'WhatsApp onay mesajı',
  whatsappReminderEnabled: 'WhatsApp hatırlatma',
  categoryId: 'Kategori',
  sectionId: 'Bölüm',
  googleReviewUrl: 'Google yorum linki',
  isActive: 'Aktif',
  isApproved: 'Onaylı',
  isVerified: 'Doğrulanmış',
  price: 'Fiyat',
  maxPrice: 'Maks. fiyat',
  durationMinutes: 'Süre (dk)',
  street: 'Sokak/Cadde',
  city: 'Şehir',
  district: 'İlçe',
  postalCode: 'Posta kodu',
  latitude: 'Enlem',
  longitude: 'Boylam',
  order: 'Sıra',
  reason: 'Gerekçe',
  status: 'Durum',
  adminNote: 'Admin notu',
};

const DAY_NAMES = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

type DayRow = { day: number; open: string; close: string; closed: boolean };

function isHoursSnapshot(value: unknown): value is { days: DayRow[] } {
  return !!value && typeof value === 'object' && Array.isArray((value as { days?: unknown }).days);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Evet' : 'Hayır';
  if (Array.isArray(value)) return value.map(formatValue).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

function HoursDiff({ before, after }: { before?: { days: DayRow[] } | null; after?: { days: DayRow[] } | null }) {
  const byDay = (snap?: { days: DayRow[] } | null) =>
    new Map((snap?.days ?? []).map((d) => [d.day, d]));
  const b = byDay(before);
  const a = byDay(after);
  const fmt = (d?: DayRow) => (!d ? '—' : d.closed ? 'Kapalı' : `${d.open} – ${d.close}`);
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-left text-slate-400">
          <th className="py-1 pr-3 font-medium">Gün</th>
          <th className="py-1 pr-3 font-medium">Önce</th>
          <th className="py-1 font-medium">Sonra</th>
        </tr>
      </thead>
      <tbody>
        {DAY_NAMES.map((name, day) => {
          const prev = b.get(day);
          const next = a.get(day);
          const changed = fmt(prev) !== fmt(next);
          return (
            <tr key={day} className={changed ? 'bg-amber-50 font-medium text-slate-900' : 'text-slate-500'}>
              <td className="py-1 pr-3">{name}</td>
              <td className="py-1 pr-3">{fmt(prev)}</td>
              <td className="py-1">{fmt(next)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function FieldDiff({ before, after }: { before?: Record<string, unknown> | null; after?: Record<string, unknown> | null }) {
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]));
  if (keys.length === 0) return <p className="text-xs text-slate-400">Alan bazlı detay kaydedilmedi.</p>;
  return (
    <dl className="grid gap-2 text-xs">
      {keys.map((key) => {
        const prev = before?.[key];
        const next = after?.[key];
        const changed = JSON.stringify(prev ?? null) !== JSON.stringify(next ?? null);
        return (
          <div
            key={key}
            className={`grid grid-cols-[140px_1fr_auto_1fr] items-start gap-2 rounded px-2 py-1 ${changed ? 'bg-amber-50' : ''}`}
          >
            <dt className="font-medium text-slate-700">{FIELD_LABELS[key] ?? key}</dt>
            <dd className="break-words text-slate-500 line-through decoration-slate-300">{formatValue(prev)}</dd>
            <dd className="text-slate-400">→</dd>
            <dd className={`break-words ${changed ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{formatValue(next)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function AuditRowItem({ row }: { row: AuditRow }) {
  const [open, setOpen] = useState(false);
  const role = ROLE_LABELS[row.actorRole] ?? ROLE_LABELS.SYSTEM;
  const actorName = row.actorUser
    ? `${row.actorUser.firstName} ${row.actorUser.lastName}`.trim()
    : row.actorRole === 'SYSTEM' ? 'Sistem' : 'Silinmiş kullanıcı';
  const hasDiff = !!row.before || !!row.after;
  const hours = isHoursSnapshot(row.before) || isHoursSnapshot(row.after);

  return (
    <div className="rounded-lg border border-slate-100 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-slate-900">
            {actionLabel(row.action)}
            {row.entityLabel && <span className="ml-2 text-slate-500">· {row.entityLabel}</span>}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{new Date(row.createdAt).toLocaleString('tr-TR')}</span>
            <span>·</span>
            <span className="text-slate-600">{actorName}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${role.className}`}>{role.label}</span>
          </p>
        </div>
        {hasDiff && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
          >
            {open ? 'Farkı gizle' : 'Önce → sonra'}
          </button>
        )}
      </div>
      {open && hasDiff && (
        <div className="mt-3 overflow-x-auto border-t border-slate-100 pt-3">
          {hours ? (
            <HoursDiff
              before={isHoursSnapshot(row.before) ? row.before : null}
              after={isHoursSnapshot(row.after) ? row.after : null}
            />
          ) : (
            <FieldDiff before={row.before} after={row.after} />
          )}
        </div>
      )}
    </div>
  );
}

export function BusinessChangeHistory({ businessId }: { businessId: string }) {
  const [action, setAction] = useState('');

  const query = useInfiniteQuery({
    queryKey: ['admin-business-changes', businessId, action],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '30' });
      if (pageParam) params.set('cursor', pageParam);
      if (action) params.set('action', action);
      const { data: res } = await api.get<ApiSuccess<AuditPage>>(
        `/api/admin/businesses/${businessId}/audit-logs?${params.toString()}`,
      );
      return res.data;
    },
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!businessId,
  });

  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">Değişiklik Geçmişi</h2>
          <p className="mt-1 text-xs text-slate-400">
            İşletme tarafında kimin neyi ne zaman değiştirdiği (sahip, personel, admin).
          </p>
        </div>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="rounded-md border border-slate-200 px-2 py-1 text-sm text-slate-700"
        >
          <option value="">Tüm işlemler</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </div>

      <div className="mt-4 space-y-3">
        {query.isLoading && <p className="text-sm text-slate-400">Yükleniyor…</p>}
        {query.isError && <p className="text-sm text-rose-600">Geçmiş yüklenemedi.</p>}
        {!query.isLoading && rows.length === 0 && (
          <p className="text-sm text-slate-400">Henüz kayıt yok.</p>
        )}
        {rows.map((row) => <AuditRowItem key={row.id} row={row} />)}
      </div>

      {query.hasNextPage && (
        <button
          type="button"
          onClick={() => query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
          className="mt-4 w-full rounded-md border border-slate-200 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {query.isFetchingNextPage ? 'Yükleniyor…' : 'Daha fazla'}
        </button>
      )}
    </section>
  );
}
