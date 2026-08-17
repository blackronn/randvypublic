'use client';
/**
 * İşletme Yönetimi > Kaynaklar
 *
 * Oda/kabin, ekipman ve diğer fiziksel kaynaklar; bakım dönemleri ve
 * hizmet-kaynak eşlemesi. Sunucu tarafı: `/api/businesses/:businessId/resources`.
 */
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { NoPermission } from '@/components/business/NoPermission';
import { PanelHeader } from '@/components/business/PanelHeader';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { DateField } from '@/components/ui/DateField';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Armchair, Clock, Pencil, Plus, Trash2 } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';
import { combineIstanbulDateTime, formatIstanbulDate, formatIstanbulTime, formatLocalDate } from '@/lib/local-date';
import type {
  BusinessResource,
  BusinessService,
  ResourceBlackout,
  ResourceType,
} from '@/types';

const TYPE_LABEL: Record<ResourceType, string> = {
  ROOM: 'Oda / Kabin',
  EQUIPMENT: 'Ekipman',
  OTHER: 'Diğer',
};

const TYPE_OPTIONS: ResourceType[] = ['ROOM', 'EQUIPMENT', 'OTHER'];

interface ResourceForm {
  name: string;
  type: ResourceType;
  capacity: string;
  notes: string;
}

const EMPTY_FORM: ResourceForm = { name: '', type: 'ROOM', capacity: '1', notes: '' };

interface BlackoutForm {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  reason: string;
}

function emptyBlackoutForm(): BlackoutForm {
  const today = formatLocalDate(new Date());
  return { startDate: today, startTime: '09:00', endDate: today, endTime: '18:00', reason: '' };
}

function formatBlackoutRange(blackout: ResourceBlackout): string {
  const dateOptions: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'long' };
  return `${formatIstanbulDate(blackout.startsAt, dateOptions)} ${formatIstanbulTime(blackout.startsAt)} – ${formatIstanbulDate(blackout.endsAt, dateOptions)} ${formatIstanbulTime(blackout.endsAt)}`;
}

export default function ResourcesPage() {
  const { data: business } = useOwnedBusiness();
  const { can, isLoading: permsLoading } = useMyPermissions();
  const qc = useQueryClient();
  const businessId = business?.id;

  const canView = can(PERMISSIONS.RESOURCES_VIEW);
  const canManage = can(PERMISSIONS.RESOURCES_MANAGE);

  // Kaynak formu
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessResource | null>(null);
  const [form, setForm] = useState<ResourceForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Silme
  const [deleteTarget, setDeleteTarget] = useState<BusinessResource | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [listError, setListError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Bakım dönemleri
  const [blackoutTarget, setBlackoutTarget] = useState<BusinessResource | null>(null);
  const [blackoutForm, setBlackoutForm] = useState<BlackoutForm>(emptyBlackoutForm);
  const [blackoutError, setBlackoutError] = useState('');
  const [blackoutSaving, setBlackoutSaving] = useState(false);
  // Sunucu kayıtlı bakım listesini döndürmediği için oturum içinde eklenenler burada tutulur.
  const [sessionBlackouts, setSessionBlackouts] = useState<Record<string, ResourceBlackout[]>>({});

  // Hizmet-kaynak eşlemesi
  const [mappingServiceId, setMappingServiceId] = useState('');
  const [mappingSelection, setMappingSelection] = useState<string[]>([]);
  const [mappingError, setMappingError] = useState('');
  const [mappingNotice, setMappingNotice] = useState('');
  const [mappingSaving, setMappingSaving] = useState(false);
  const [savedMapping, setSavedMapping] = useState<Record<string, string[]>>({});

  const resourcesQuery = useQuery({
    queryKey: ['business-resources', businessId],
    queryFn: () =>
      api
        .get<{ data: BusinessResource[] }>(`/api/businesses/${businessId}/resources`)
        .then(unwrap),
    enabled: !!businessId && canView,
  });

  const servicesQuery = useQuery({
    queryKey: ['business-resource-services', businessId],
    queryFn: () =>
      api.get<{ data: BusinessService[] }>(`/api/businesses/${businessId}/services`).then(unwrap),
    enabled: !!businessId && canView,
  });

  const resources = useMemo(() => resourcesQuery.data ?? [], [resourcesQuery.data]);
  const services = servicesQuery.data ?? [];
  const activeResources = useMemo(() => resources.filter((r) => r.isActive), [resources]);

  const refreshResources = () =>
    qc.invalidateQueries({ queryKey: ['business-resources', businessId] });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (resource: BusinessResource) => {
    setEditing(resource);
    setForm({
      name: resource.name,
      type: resource.type,
      capacity: String(resource.capacity),
      notes: resource.notes ?? '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const setField = (key: keyof ResourceForm, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const submitForm = async () => {
    if (!businessId) return;
    const name = form.name.trim();
    if (!name) {
      setFormError('Kaynak adı zorunludur.');
      return;
    }
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
      setFormError('Kapasite 1 ile 100 arasında bir tam sayı olmalıdır.');
      return;
    }

    setFormError('');
    setSubmitting(true);
    try {
      const payload = {
        name,
        type: form.type,
        capacity,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        await api.patch(`/api/businesses/${businessId}/resources/${editing.id}`, payload);
      } else {
        await api.post(`/api/businesses/${businessId}/resources`, payload);
      }
      await refreshResources();
      setFormOpen(false);
    } catch (error) {
      setFormError(apiMessage(error, 'Kaynak kaydedilemedi.'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (resource: BusinessResource) => {
    if (!businessId) return;
    setTogglingId(resource.id);
    setListError('');
    try {
      await api.patch(`/api/businesses/${businessId}/resources/${resource.id}`, {
        isActive: !resource.isActive,
      });
      await refreshResources();
    } catch (error) {
      setListError(apiMessage(error, 'Kaynak güncellenemedi.'));
    } finally {
      setTogglingId(null);
    }
  };

  const openDelete = (resource: BusinessResource) => {
    setDeleteTarget(resource);
    setDeleteError('');
    setDeleteBlocked(false);
  };

  const confirmDelete = async () => {
    if (!businessId || !deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/api/businesses/${businessId}/resources/${deleteTarget.id}`);
      await refreshResources();
      setDeleteTarget(null);
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status;
      setDeleteError(apiMessage(error, 'Kaynak silinemedi.'));
      setDeleteBlocked(status === 409);
    } finally {
      setDeleting(false);
    }
  };

  const deactivateInsteadOfDelete = async () => {
    if (!businessId || !deleteTarget) return;
    setDeleting(true);
    try {
      await api.patch(`/api/businesses/${businessId}/resources/${deleteTarget.id}`, {
        isActive: false,
      });
      await refreshResources();
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(apiMessage(error, 'Kaynak pasifleştirilemedi.'));
    } finally {
      setDeleting(false);
    }
  };

  const openBlackouts = (resource: BusinessResource) => {
    setBlackoutTarget(resource);
    setBlackoutForm(emptyBlackoutForm());
    setBlackoutError('');
  };

  const setBlackoutField = (key: keyof BlackoutForm, value: string) =>
    setBlackoutForm((prev) => ({ ...prev, [key]: value }));

  const addBlackout = async () => {
    if (!businessId || !blackoutTarget) return;
    const { startDate, startTime, endDate, endTime } = blackoutForm;
    if (!startDate || !startTime || !endDate || !endTime) {
      setBlackoutError('Başlangıç ve bitiş tarih/saati zorunludur.');
      return;
    }
    const startsAt = combineIstanbulDateTime(startDate, startTime);
    const endsAt = combineIstanbulDateTime(endDate, endTime);
    if (new Date(endsAt) <= new Date(startsAt)) {
      setBlackoutError('Bitiş, başlangıçtan sonra olmalıdır.');
      return;
    }

    setBlackoutError('');
    setBlackoutSaving(true);
    try {
      const created = await api
        .post<{ data: ResourceBlackout }>(
          `/api/businesses/${businessId}/resources/${blackoutTarget.id}/blackouts`,
          { startsAt, endsAt, reason: blackoutForm.reason.trim() || null },
        )
        .then(unwrap);
      setSessionBlackouts((prev) => ({
        ...prev,
        [blackoutTarget.id]: [...(prev[blackoutTarget.id] ?? []), created],
      }));
      setBlackoutForm(emptyBlackoutForm());
    } catch (error) {
      setBlackoutError(apiMessage(error, 'Bakım kaydı eklenemedi.'));
    } finally {
      setBlackoutSaving(false);
    }
  };

  const removeBlackout = async (blackout: ResourceBlackout) => {
    if (!businessId || !blackoutTarget) return;
    setBlackoutError('');
    try {
      await api.delete(`/api/businesses/${businessId}/resources/blackouts/${blackout.id}`);
      setSessionBlackouts((prev) => ({
        ...prev,
        [blackoutTarget.id]: (prev[blackoutTarget.id] ?? []).filter((b) => b.id !== blackout.id),
      }));
    } catch (error) {
      setBlackoutError(apiMessage(error, 'Bakım kaydı silinemedi.'));
    }
  };

  const selectMappingService = (serviceId: string) => {
    setMappingServiceId(serviceId);
    setMappingSelection(savedMapping[serviceId] ?? []);
    setMappingError('');
    setMappingNotice('');
  };

  const toggleMappingResource = (resourceId: string) => {
    setMappingSelection((prev) =>
      prev.includes(resourceId) ? prev.filter((id) => id !== resourceId) : [...prev, resourceId],
    );
    setMappingNotice('');
  };

  const saveMapping = async () => {
    if (!businessId || !mappingServiceId) return;
    setMappingError('');
    setMappingNotice('');
    setMappingSaving(true);
    try {
      await api.put(
        `/api/businesses/${businessId}/resources/service-requirements/${mappingServiceId}`,
        { resourceIds: mappingSelection },
      );
      setSavedMapping((prev) => ({ ...prev, [mappingServiceId]: mappingSelection }));
      await refreshResources();
      setMappingNotice(
        mappingSelection.length === 0
          ? 'Kaydedildi: bu hizmet artık kaynak gerektirmiyor.'
          : `Kaydedildi: ${mappingSelection.length} kaynak bu hizmete bağlandı.`,
      );
    } catch (error) {
      setMappingError(apiMessage(error, 'Eşleme kaydedilemedi.'));
    } finally {
      setMappingSaving(false);
    }
  };

  if (!permsLoading && !canView) return <NoPermission />;

  const blackoutList = blackoutTarget ? sessionBlackouts[blackoutTarget.id] ?? [] : [];

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader
        title="Kaynaklar"
        subtitle="Oda, kabin ve ekipmanları tanımla; hizmetlere bağla"
        right={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus size={14} /> Kaynak Ekle
            </Button>
          ) : undefined
        }
      />

      <div className="bg-primary-50 border border-primary/20 rounded-xl p-4 mb-6">
        <p className="text-sm text-ink-mid leading-6">
          Kaynak, randevu süresince tutulan fiziksel bir yerdir: lazer odası, pedikür kabini,
          cihaz... Bir hizmete kaynak bağlarsanız randevu alınırken müsait kaynaklardan biri
          otomatik atanır, hiçbiri müsait değilse randevu oluşturulamaz.{' '}
          <strong>Hiçbir hizmete kaynak bağlamazsanız randevu akışı bugünkü gibi çalışır.</strong>
        </p>
      </div>

      {listError && (
        <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg mb-4">{listError}</p>
      )}

      {resourcesQuery.isLoading ? (
        <div className="space-y-2">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-20" />)}
        </div>
      ) : resourcesQuery.isError ? (
        <PanelErrorBox
          message="Kaynaklar yüklenemedi."
          onRetry={() => void resourcesQuery.refetch()}
        />
      ) : resources.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <Armchair size={32} className="mx-auto text-ink-dim mb-3" />
          <p className="text-sm text-ink-dim">Henüz kaynak tanımlanmamış.</p>
          <Button size="sm" variant="outline" className="mt-4" onClick={openCreate}>
            İlk kaynağı ekle
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {resources.map((resource) => (
            <div key={resource.id} className="p-4 flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className={cn('font-medium text-sm', !resource.isActive && 'text-ink-dim')}>
                    {resource.name}
                  </p>
                  <Badge variant="neutral">{TYPE_LABEL[resource.type]}</Badge>
                  {!resource.isActive && <Badge variant="warning">Pasif</Badge>}
                </div>
                <p className="text-xs text-ink-dim mt-1">
                  Aynı anda {resource.capacity} randevu
                  {typeof resource._count?.requirements === 'number'
                    ? ` · ${resource._count.requirements} hizmete bağlı`
                    : ''}
                </p>
                {resource.notes && <p className="text-xs text-ink-dim mt-0.5">{resource.notes}</p>}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canManage && (
                <>
                <button
                  type="button"
                  onClick={() => openBlackouts(resource)}
                  aria-label="Bakım dönemleri"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                >
                  <Clock size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(resource)}
                  aria-label="Kaynağı düzenle"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                >
                  <Pencil size={16} />
                </button>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={togglingId === resource.id}
                  onClick={() => void toggleActive(resource)}
                >
                  {resource.isActive ? 'Pasifleştir' : 'Aktifleştir'}
                </Button>
                <button
                  type="button"
                  onClick={() => openDelete(resource)}
                  aria-label="Kaynağı sil"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger"
                >
                  <Trash2 size={16} />
                </button>
                </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Hizmet - kaynak eşlemesi — kaynak yönetimi yetkisine bağlı. */}
      {canManage && (
      <div className="bg-white rounded-xl border border-border-soft p-5 mt-8">
        <h2 className="font-semibold">Hizmet - Kaynak Eşlemesi</h2>
        <p className="text-sm text-ink-dim mt-1 leading-6">
          Bir hizmetin hangi kaynakları kullanabileceğini seçin. Kaydettiğiniz liste, hizmetin
          kaynak listesinin tamamının yerine geçer.
        </p>

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Hizmet</label>
            <select
              value={mappingServiceId}
              onChange={(e) => selectMappingService(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              <option value="">Hizmet seçin</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>

          {mappingServiceId && (
            <>
              {activeResources.length === 0 ? (
                <p className="text-sm text-ink-dim">
                  Aktif kaynak yok. Önce bir kaynak ekleyin.
                </p>
              ) : (
                <div className="space-y-1">
                  {activeResources.map((resource) => {
                    const checked = mappingSelection.includes(resource.id);
                    return (
                      <label
                        key={resource.id}
                        className={cn(
                          'flex items-center gap-3 px-3 py-2 rounded-lg border cursor-pointer text-sm',
                          checked
                            ? 'border-primary/40 bg-primary-50'
                            : 'border-border-soft hover:bg-surface-low',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMappingResource(resource.id)}
                          className="h-4 w-4 accent-primary"
                        />
                        <span className="flex-1 min-w-0 truncate">{resource.name}</span>
                        <span className="text-xs text-ink-dim shrink-0">
                          {TYPE_LABEL[resource.type]}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              <div
                className={cn(
                  'rounded-lg p-3 text-xs leading-5',
                  mappingSelection.length === 0
                    ? 'border border-amber-200 bg-amber-50 text-amber-800'
                    : 'bg-surface-low text-ink-mid',
                )}
              >
                {mappingSelection.length === 0 ? (
                  <>
                    <strong>Hiçbirini seçmezseniz bu hizmet kaynak GEREKTİRMEZ.</strong> Randevu,
                    oda/ekipman kontrolü yapılmadan bugünkü gibi oluşturulur. Bu bir eksik ayar
                    değil, geçerli bir seçimdir.
                  </>
                ) : (
                  <>
                    Randevu alınırken seçili {mappingSelection.length} kaynaktan müsait olan ilki
                    atanır; hiçbiri müsait değilse randevu oluşturulamaz.
                  </>
                )}
              </div>

              <p className="text-xs text-ink-dim leading-5">
                Hizmetin sunucuda kayıtlı mevcut eşlemesi bu ekrana geri okunamıyor; kaydettiğiniz
                seçim eşlemenin son hali olur.
              </p>

              {mappingError && (
                <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{mappingError}</p>
              )}
              {mappingNotice && (
                <p className="text-sm text-emerald-700 bg-emerald-50 px-3 py-2 rounded-lg">
                  {mappingNotice}
                </p>
              )}

              <Button onClick={() => void saveMapping()} loading={mappingSaving}>
                Eşlemeyi Kaydet
              </Button>
            </>
          )}
        </div>
      </div>
      )}

      {/* Kaynak formu */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Kaynağı Düzenle' : 'Kaynak Ekle'}
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Kaynak adı"
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="Lazer Odası, 2 No'lu Kabin, Cihaz..."
          />

          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Tür</label>
            <select
              value={form.type}
              onChange={(e) => setField('type', e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary bg-white"
            >
              {TYPE_OPTIONS.map((type) => (
                <option key={type} value={type}>
                  {TYPE_LABEL[type]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Input
              label="Kapasite"
              type="number"
              min={1}
              max={100}
              value={form.capacity}
              onChange={(e) => setField('capacity', e.target.value)}
            />
            <p className="text-xs text-ink-dim mt-1.5">
              Bu kaynağın aynı anda kaç randevu barındırabileceği. İki koltuklu bir oda için 2.
            </p>
          </div>

          <Input
            label="Not (isteğe bağlı)"
            value={form.notes}
            onChange={(e) => setField('notes', e.target.value)}
            placeholder="Zemin kat, pencere kenarı..."
          />

          {formError && (
            <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{formError}</p>
          )}

          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setFormOpen(false)} className="flex-1">
              Vazgeç
            </Button>
            <Button onClick={() => void submitForm()} loading={submitting} className="flex-1">
              {editing ? 'Kaydet' : 'Ekle'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Bakım dönemleri */}
      <Modal
        open={!!blackoutTarget}
        onClose={() => setBlackoutTarget(null)}
        title={blackoutTarget ? `${blackoutTarget.name} · Bakım Dönemleri` : 'Bakım Dönemleri'}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-dim leading-6">
            Bakım döneminde bu kaynak randevulara tahsis edilmez.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Başlangıç tarihi</label>
              <DateField
                value={blackoutForm.startDate}
                onChange={(e) => setBlackoutField('startDate', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Başlangıç saati</label>
              <input
                type="time"
                value={blackoutForm.startTime}
                onChange={(e) => setBlackoutField('startTime', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Bitiş tarihi</label>
              <DateField
                value={blackoutForm.endDate}
                onChange={(e) => setBlackoutField('endDate', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft bg-white text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-dim mb-1">Bitiş saati</label>
              <input
                type="time"
                value={blackoutForm.endTime}
                onChange={(e) => setBlackoutField('endTime', e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border-soft text-sm focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <Input
            label="Neden (isteğe bağlı)"
            value={blackoutForm.reason}
            onChange={(e) => setBlackoutField('reason', e.target.value)}
            placeholder="Cihaz bakımı, boya badana..."
          />

          {blackoutError && (
            <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{blackoutError}</p>
          )}

          <Button onClick={() => void addBlackout()} loading={blackoutSaving} fullWidth>
            <Plus size={14} /> Bakım Dönemi Ekle
          </Button>

          <div className="border-t border-border-soft pt-4">
            <p className="text-xs text-ink-dim leading-5 mb-3">
              Aşağıda yalnızca bu oturumda eklediğiniz bakım kayıtları görünür. Daha önce eklenenler
              sunucuda geçerlidir ancak bu listede görünmez.
            </p>
            {blackoutList.length === 0 ? (
              <p className="text-sm text-ink-dim">Bu oturumda eklenmiş bakım kaydı yok.</p>
            ) : (
              <div className="space-y-2">
                {blackoutList.map((blackout) => (
                  <div
                    key={blackout.id}
                    className="flex items-start gap-3 rounded-lg border border-border-soft p-3"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{formatBlackoutRange(blackout)}</p>
                      {blackout.reason && (
                        <p className="text-xs text-ink-dim mt-0.5">{blackout.reason}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeBlackout(blackout)}
                      aria-label="Bakım kaydını sil"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Silme onayı */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Kaynağı Sil"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-mid">
            <strong>{deleteTarget?.name}</strong> kalıcı olarak silinecek. Devam edilsin mi?
          </p>

          {deleteError && (
            <div
              className={cn(
                'rounded-lg p-3 text-sm',
                deleteBlocked
                  ? 'border border-amber-200 bg-amber-50 text-amber-900'
                  : 'bg-red-50 text-danger',
              )}
            >
              {deleteError}
            </div>
          )}

          {deleteBlocked ? (
            <div className="grid gap-2">
              <Button
                variant="primary"
                onClick={() => void deactivateInsteadOfDelete()}
                loading={deleting}
                fullWidth
              >
                Bunun yerine pasifleştir
              </Button>
              <Button variant="ghost" onClick={() => setDeleteTarget(null)} fullWidth>
                Vazgeç
              </Button>
            </div>
          ) : (
            <div className="flex gap-3">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)} className="flex-1">
                Vazgeç
              </Button>
              <Button
                variant="danger"
                onClick={() => void confirmDelete()}
                loading={deleting}
                className="flex-1"
              >
                Sil
              </Button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
