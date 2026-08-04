'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Save, Smartphone } from 'lucide-react';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

type Platform = 'IOS' | 'ANDROID';

interface MobileReleasePolicy {
  id: string;
  platform: Platform;
  minimumVersion: string;
  latestVersion: string;
  storeUrl: string;
  forceUpdateTitle: string;
  forceUpdateMessage: string;
  recommendedUpdateEnabled: boolean;
  maintenanceMode: boolean;
  updatedAt: string;
  updatedBy?: { firstName: string; lastName: string; email: string } | null;
}

type PolicyDraft = Pick<
  MobileReleasePolicy,
  | 'minimumVersion'
  | 'latestVersion'
  | 'storeUrl'
  | 'forceUpdateTitle'
  | 'forceUpdateMessage'
  | 'recommendedUpdateEnabled'
  | 'maintenanceMode'
>;

const LABELS: Record<Platform, { title: string; subtitle: string }> = {
  IOS: { title: 'iOS', subtitle: 'App Store' },
  ANDROID: { title: 'Android', subtitle: 'Google Play' },
};

function PolicyCard({ policy, onSaved }: { policy: MobileReleasePolicy; onSaved: () => void }) {
  const [draft, setDraft] = useState<PolicyDraft>({
    minimumVersion: policy.minimumVersion,
    latestVersion: policy.latestVersion,
    storeUrl: policy.storeUrl,
    forceUpdateTitle: policy.forceUpdateTitle,
    forceUpdateMessage: policy.forceUpdateMessage,
    recommendedUpdateEnabled: policy.recommendedUpdateEnabled,
    maintenanceMode: policy.maintenanceMode,
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDraft({
      minimumVersion: policy.minimumVersion,
      latestVersion: policy.latestVersion,
      storeUrl: policy.storeUrl,
      forceUpdateTitle: policy.forceUpdateTitle,
      forceUpdateMessage: policy.forceUpdateMessage,
      recommendedUpdateEnabled: policy.recommendedUpdateEnabled,
      maintenanceMode: policy.maintenanceMode,
    });
  }, [policy]);

  const updateDraft = <K extends keyof PolicyDraft>(key: K, value: PolicyDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    const minimumChanged = draft.minimumVersion !== policy.minimumVersion;
    if (
      minimumChanged &&
      !window.confirm(
        `Minimum sürümü ${policy.minimumVersion} → ${draft.minimumVersion} olarak değiştirmek istediğinize emin misiniz? Bu sürümün altındaki kullanıcılar uygulamaya giremeyecek.`,
      )
    ) {
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      await api.patch(`/api/admin/mobile-release-policies/${policy.platform.toLowerCase()}`, {
        ...draft,
        confirmMinimumVersionChange: minimumChanged,
      });
      setMessage({ tone: 'success', text: 'Sürüm politikası kaydedildi.' });
      onSaved();
    } catch (error: unknown) {
      const apiError = error as { response?: { data?: { message?: string } } };
      setMessage({
        tone: 'error',
        text: apiError.response?.data?.message ?? 'Sürüm politikası kaydedilemedi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const meta = LABELS[policy.platform];
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-primary">
            <Smartphone size={22} />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{meta.title}</h2>
            <p className="text-sm text-slate-500">{meta.subtitle}</p>
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            draft.maintenanceMode ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
          }`}
        >
          {draft.maintenanceMode ? 'Bakımda' : 'Aktif'}
        </span>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium text-slate-700">
          Minimum desteklenen sürüm
          <input
            value={draft.minimumVersion}
            onChange={(event) => updateDraft('minimumVersion', event.target.value.trim())}
            placeholder="1.0.2"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono outline-none focus:border-primary"
          />
          <span className="block text-xs font-normal text-amber-700">
            Bunun altındaki sürümler zorunlu güncelleme ekranında kalır.
          </span>
        </label>

        <label className="space-y-1.5 text-sm font-medium text-slate-700">
          Mağazadaki son sürüm
          <input
            value={draft.latestVersion}
            onChange={(event) => updateDraft('latestVersion', event.target.value.trim())}
            placeholder="1.0.2"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono outline-none focus:border-primary"
          />
          <span className="block text-xs font-normal text-slate-500">
            Minimumdan eski değilse kullanıcıya isteğe bağlı öneri gösterilebilir.
          </span>
        </label>

        <label className="space-y-1.5 text-sm font-medium text-slate-700 md:col-span-2">
          Mağaza bağlantısı
          <input
            value={draft.storeUrl}
            onChange={(event) => updateDraft('storeUrl', event.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-primary"
          />
        </label>

        <label className="space-y-1.5 text-sm font-medium text-slate-700 md:col-span-2">
          Güncelleme başlığı
          <input
            value={draft.forceUpdateTitle}
            onChange={(event) => updateDraft('forceUpdateTitle', event.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-primary"
          />
        </label>

        <label className="space-y-1.5 text-sm font-medium text-slate-700 md:col-span-2">
          Güncelleme mesajı
          <textarea
            value={draft.forceUpdateMessage}
            onChange={(event) => updateDraft('forceUpdateMessage', event.target.value)}
            rows={3}
            className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-primary"
          />
        </label>

        <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
          <span>
            <span className="block text-sm font-semibold text-slate-800">Önerilen güncelleme</span>
            <span className="block text-xs text-slate-500">
              Zorunlu olmayan son sürüm uyarısını göster
            </span>
          </span>
          <input
            type="checkbox"
            checked={draft.recommendedUpdateEnabled}
            onChange={(event) => updateDraft('recommendedUpdateEnabled', event.target.checked)}
            className="h-5 w-5 accent-emerald-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50/50 p-4">
          <span>
            <span className="block text-sm font-semibold text-red-800">Bakım modu</span>
            <span className="block text-xs text-red-600">
              Bu platformdaki mobil kullanımı geçici durdur
            </span>
          </span>
          <input
            type="checkbox"
            checked={draft.maintenanceMode}
            onChange={(event) => updateDraft('maintenanceMode', event.target.checked)}
            className="h-5 w-5 accent-red-600"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-5 py-4">
        <div className="min-h-5 text-sm">
          {message?.tone === 'success' && (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 size={16} /> {message.text}
            </span>
          )}
          {message?.tone === 'error' && (
            <span className="inline-flex items-center gap-1.5 text-red-700">
              <AlertTriangle size={16} /> {message.text}
            </span>
          )}
          {!message && policy.updatedBy && (
            <span className="text-xs text-slate-500">
              Son değişiklik: {policy.updatedBy.firstName} {policy.updatedBy.lastName}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          <Save size={17} /> {saving ? 'Kaydediliyor…' : 'Kaydet'}
        </button>
      </div>
    </section>
  );
}

export default function MobileVersionsPage() {
  const policies = useQuery({
    queryKey: ['admin-mobile-release-policies'],
    queryFn: async () => {
      const { data: response } = await api.get<ApiSuccess<MobileReleasePolicy[]>>(
        '/api/admin/mobile-release-policies',
      );
      return response.data;
    },
  });

  return (
    <div>
      <Header
        title="Mobil Sürümler"
        subtitle="iOS ve Android için mağaza sürümü, zorunlu güncelleme ve bakım politikaları"
      />

      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <p className="font-semibold">Minimum sürümü mağaza yayını tamamlanmadan yükseltmeyin.</p>
        <p className="mt-1">
          App Store veya Google Play yeni sürümü henüz dağıtmıyorsa kullanıcı güncelleme ekranından
          çıkamaz.
        </p>
      </div>

      {policies.isLoading ? (
        <p className="text-sm text-slate-500">Sürüm politikaları yükleniyor…</p>
      ) : policies.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Sürüm politikaları alınamadı. Migration ve API deploy durumunu kontrol edin.
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {policies.data?.map((policy) => (
            <PolicyCard
              key={policy.platform}
              policy={policy}
              onSaved={() => void policies.refetch()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
