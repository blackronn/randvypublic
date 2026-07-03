'use client';

import { useQuery } from '@tanstack/react-query';
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle, MinusCircle } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';
import { cn } from '@/lib/utils';

type HealthStatus = 'ok' | 'degraded' | 'down' | 'unconfigured';

interface HealthCheck {
  key: string;
  label: string;
  status: HealthStatus;
  latencyMs: number | null;
  message: string;
}

interface SystemHealth {
  checkedAt: string;
  api: { label: string; uptimeSec: number; node: string; env: string };
  checks: HealthCheck[];
}

const STATUS_META: Record<
  HealthStatus,
  { label: string; dot: string; text: string; Icon: typeof CheckCircle2 }
> = {
  ok: { label: 'Çalışıyor', dot: 'bg-emerald-500', text: 'text-emerald-600', Icon: CheckCircle2 },
  degraded: { label: 'Sorunlu', dot: 'bg-amber-500', text: 'text-amber-600', Icon: AlertTriangle },
  down: { label: 'Çalışmıyor', dot: 'bg-red-500', text: 'text-red-600', Icon: XCircle },
  unconfigured: {
    label: 'Yapılandırılmamış',
    dot: 'bg-slate-300',
    text: 'text-slate-400',
    Icon: MinusCircle,
  },
};

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} gün ${h} sa`;
  if (h > 0) return `${h} sa ${m} dk`;
  return `${m} dk`;
}

export default function SystemPage() {
  // API'ye auth'suz ping — admin endpoint'i patlasa bile API ayakta mı görebilelim
  const apiPing = useQuery({
    queryKey: ['api-ping'],
    queryFn: async () => {
      const start = performance.now();
      await api.get('/health');
      return Math.round(performance.now() - start);
    },
    refetchInterval: 30_000,
    retry: 1,
  });

  const health = useQuery({
    queryKey: ['system-health'],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<SystemHealth>>('/api/admin/system-health');
      return res.data;
    },
    refetchInterval: 30_000,
    retry: 1,
  });

  const checks = health.data?.checks ?? [];
  const problems = checks.filter((c) => c.status === 'down' || c.status === 'degraded');
  const apiDown = apiPing.isError && health.isError;

  return (
    <div>
      <Header title="Sistem Durumu" subtitle="Neon, Stripe, Resend, R2, Vercel, Cloudflare" />

      {/* ── Özet bandı ── */}
      <div
        className={cn(
          'mb-6 flex flex-wrap items-center gap-3 rounded-xl border p-4',
          apiDown
            ? 'border-red-200 bg-red-50'
            : problems.length > 0
              ? 'border-amber-200 bg-amber-50'
              : 'border-emerald-200 bg-emerald-50',
        )}
      >
        {apiDown ? (
          <>
            <XCircle className="text-red-600" size={22} />
            <div>
              <p className="font-semibold text-red-700">API&apos;ye ulaşılamıyor</p>
              <p className="text-sm text-red-600">
                Railway&apos;deki API servisi yanıt vermiyor — Railway paneline bakın.
              </p>
            </div>
          </>
        ) : problems.length > 0 ? (
          <>
            <AlertTriangle className="text-amber-600" size={22} />
            <p className="font-semibold text-amber-700">
              {problems.length} serviste sorun var: {problems.map((p) => p.label).join(', ')}
            </p>
          </>
        ) : (
          <>
            <CheckCircle2 className="text-emerald-600" size={22} />
            <p className="font-semibold text-emerald-700">
              {health.isLoading ? 'Kontrol ediliyor…' : 'Tüm sistemler çalışıyor'}
            </p>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            health.refetch();
            apiPing.refetch();
          }}
          className="ml-auto flex items-center gap-2 rounded-lg border bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw size={14} className={health.isFetching ? 'animate-spin' : ''} />
          Yenile
        </button>
      </div>

      {/* ── Servis kartları ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* API kartı — client'tan ölçülen ping */}
        <div className="rounded-xl border bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="font-medium text-slate-800">
              {health.data?.api.label ?? 'API (Railway)'}
            </p>
            <span
              className={cn(
                'h-2.5 w-2.5 rounded-full',
                apiPing.isError ? 'bg-red-500' : apiPing.data != null ? 'bg-emerald-500' : 'bg-slate-300',
              )}
            />
          </div>
          <p
            className={cn(
              'mt-1 text-sm font-medium',
              apiPing.isError ? 'text-red-600' : 'text-emerald-600',
            )}
          >
            {apiPing.isError ? 'Çalışmıyor' : apiPing.data != null ? 'Çalışıyor' : 'Kontrol ediliyor…'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {apiPing.isError
              ? 'Tarayıcıdan /health isteği başarısız'
              : apiPing.data != null
                ? `Yanıt süresi ${apiPing.data} ms`
                : ''}
            {health.data && (
              <>
                {' · '}çalışma süresi {formatUptime(health.data.api.uptimeSec)} · Node{' '}
                {health.data.api.node} · {health.data.api.env}
              </>
            )}
          </p>
        </div>

        {health.isError && !apiDown && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 sm:col-span-2">
            <p className="font-medium text-red-700">Sistem durumu alınamadı</p>
            <p className="mt-1 text-xs text-red-600">
              API ayakta ama /api/admin/system-health hata döndü. API loglarına bakın.
            </p>
          </div>
        )}

        {health.isLoading &&
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border bg-white p-4">
              <div className="h-4 w-2/3 rounded bg-slate-100" />
              <div className="mt-3 h-3 w-1/3 rounded bg-slate-100" />
            </div>
          ))}

        {checks.map((check) => {
          const meta = STATUS_META[check.status];
          return (
            <div key={check.key} className="rounded-xl border bg-white p-4">
              <div className="flex items-center justify-between">
                <p className="font-medium text-slate-800">{check.label}</p>
                <span className={cn('h-2.5 w-2.5 rounded-full', meta.dot)} />
              </div>
              <p className={cn('mt-1 flex items-center gap-1.5 text-sm font-medium', meta.text)}>
                <meta.Icon size={15} />
                {meta.label}
                {check.latencyMs != null && check.status !== 'unconfigured' && (
                  <span className="font-normal text-slate-400">· {check.latencyMs} ms</span>
                )}
              </p>
              <p className="mt-1 text-xs text-slate-500">{check.message}</p>
            </div>
          );
        })}
      </div>

      {health.data && (
        <p className="mt-4 text-xs text-slate-400">
          Son kontrol: {new Date(health.data.checkedAt).toLocaleTimeString('tr-TR')} — 30 saniyede
          bir otomatik yenilenir.
        </p>
      )}
    </div>
  );
}
