'use client';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, ShieldCheck } from '@/components/icons';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { StaffPermissionsModal } from '@/components/business/StaffPermissionsModal';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/utils';
import type { BusinessStaff, BusinessService } from '@/types';

interface StaffForm {
  firstName: string;
  lastName: string;
  bio: string;
  email: string;
  phone: string;
  serviceIds: string[];
}

const EMPTY: StaffForm = { firstName: '', lastName: '', bio: '', email: '', phone: '', serviceIds: [] };

export default function StaffPage() {
  const { data: business, staffId: myStaffId } = useOwnedBusiness();
  const { can, isOwner } = useMyPermissions();
  const qc = useQueryClient();
  const canManage = can(PERMISSIONS.STAFF_MANAGE);
  const canViewPermissions = can(PERMISSIONS.STAFF_PERMISSIONS_VIEW);
  const canManagePermissions = can(PERMISSIONS.STAFF_PERMISSIONS_MANAGE);
  const [permStaffId, setPermStaffId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessStaff | null>(null);
  const [form, setForm] = useState<StaffForm>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [credModal, setCredModal] = useState<{ email: string; tempPassword: string } | null>(null);

  // /staff/manage → owner için tüm staff (isOwner flag + isActive + workHours dahil)
  // /staff → public, sadece active staff. Yönetim sayfası /manage'i kullanır.
  const { data, isLoading } = useQuery({
    queryKey: ['staff-manage', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessStaff[] }>(`/api/businesses/${business!.id}/staff/manage`)
        .then(unwrap),
    enabled: !!business,
  });

  const { data: services } = useQuery({
    queryKey: ['services', business?.id],
    queryFn: () =>
      api
        .get<{ data: BusinessService[] }>(`/api/businesses/${business!.id}/services`)
        .then(unwrap),
    enabled: !!business && modalOpen,
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (s: BusinessStaff) => {
    setEditing(s);
    setForm({
      firstName: s.firstName,
      lastName: s.lastName,
      bio: s.bio ?? '',
      email: '',
      phone: '',
      serviceIds: (s.services ?? []).map((sv: any) => sv.id ?? sv.serviceId ?? sv),
    });
    setFormError('');
    setModalOpen(true);
  };

  const toggleService = (id: string) =>
    setForm((p) => ({
      ...p,
      serviceIds: p.serviceIds.includes(id)
        ? p.serviceIds.filter((x) => x !== id)
        : [...p.serviceIds, id],
    }));

  const handleSubmit = async () => {
    if (!business) return;
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError('Ad ve soyad zorunludur.');
      return;
    }
    if (form.serviceIds.length === 0) {
      setFormError('En az bir hizmet seçilmelidir.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const body: any = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        bio: form.bio.trim() || undefined,
        serviceIds: form.serviceIds,
      };
      if (!editing) {
        body.email = form.email.trim() || undefined;
        body.phone = form.phone.trim() || undefined;
      }
      if (editing) {
        await api.put(`/api/businesses/${business.id}/staff/${editing.id}`, body);
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['staff-manage', business.id] }),
          qc.invalidateQueries({ queryKey: ['staff', business.id] }),
        ]);
        setModalOpen(false);
      } else {
        const res = await api.post<{ data: { tempPassword?: string; email?: string } }>(
          `/api/businesses/${business.id}/staff`,
          body,
        );
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['staff-manage', business.id] }),
          qc.invalidateQueries({ queryKey: ['staff', business.id] }),
        ]);
        setModalOpen(false);
        const tp = res.data?.data?.tempPassword;
        const em = res.data?.data?.email;
        if (tp && em) setCredModal({ email: em, tempPassword: tp });
      }
    } catch (e: any) {
      setFormError(e.response?.data?.message ?? e.response?.data?.error ?? 'İşlem başarısız');
    } finally {
      setSubmitting(false);
    }
  };

  // Liste yenilendiğinde açık modal güncel kaydı görsün diye id üzerinden çözülür.
  const permStaff = (data ?? []).find((s) => s.id === permStaffId) ?? null;

  const handleDelete = async (id: string) => {
    if (!business) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/api/businesses/${business.id}/staff/${id}`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['staff-manage', business.id] }),
        qc.invalidateQueries({ queryKey: ['staff', business.id] }),
        qc.invalidateQueries({ queryKey: ['business-detail'] }),
      ]);
      setDeleteId(null);
    } catch (error: any) {
      setDeleteError(
        error?.response?.data?.message ??
        error?.response?.data?.error ??
        'Personel silinemedi.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Personel"
        subtitle="Personel ekle, düzenle ve izinleri yönet"
        right={
          canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus size={14} /> Personel Ekle
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-40" />)}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(data ?? []).map((s) => (
            <div
              key={s.id}
              className={cn(
                'rounded-xl border p-4 text-center relative',
                s.isOwner
                  ? 'bg-amber-50/40 border-amber-200 ring-1 ring-amber-100'
                  : 'bg-white border-border-soft',
              )}
            >
              {s.isOwner && (
                <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-[10px] font-bold text-amber-800 tracking-wider">
                  ★ SAHİP
                </span>
              )}
              <Avatar src={s.avatarUrl} name={`${s.firstName} ${s.lastName}`} size={72} className="mx-auto" />
              <p className="font-semibold mt-3">{s.firstName} {s.lastName}</p>
              {s.bio && <p className="text-xs text-ink-dim mt-1 line-clamp-2">{s.bio}</p>}
              <div className="mt-3 space-y-2">
                {canManage && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => openEdit(s)}>
                      <Pencil size={12} /> Düzenle
                    </Button>
                    {/* Owner kendi staff kaydını silemez — UI'da da gizle */}
                    {!s.isOwner && (
                      <button
                        onClick={() => {
                          setDeleteError('');
                          setDeleteId(s.id);
                        }}
                        className="p-2 rounded-lg border border-border-soft hover:bg-red-50 hover:border-red-200 text-ink-dim hover:text-danger"
                        title="Sil"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                )}

                {/*
                  İşletme sahibinin ekranı da açılır: kullanmadığı bölümleri
                  kapatarak paneli sadeleştirebiliyor. Sahibin satırını yalnızca
                  sahip açabilir — yetki verilmiş bir personel işletme sahibinin
                  yetkilerini düzenleyememeli.
                */}
                {s.isOwner && !isOwner ? (
                  <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800">
                    İşletme sahibi tüm yetkilere sahiptir
                  </p>
                ) : canViewPermissions || s.id === myStaffId ? (
                  // Kendi listesini herkes görür: sunucu kendi kaydında
                  // `permissions` alanını her zaman gönderiyor.
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    onClick={() => setPermStaffId(s.id)}
                  >
                    <ShieldCheck size={13} />
                    Yetkiler
                    {Array.isArray(s.permissions) && (
                      <span className="text-xs text-ink-dim">({s.permissions.length})</span>
                    )}
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          {(data ?? []).length === 0 && (
            <div className="col-span-full p-12 text-center text-ink-dim bg-white rounded-xl border border-border-soft">
              Henüz personel yok.
            </div>
          )}
        </div>
      )}

      {/* Yetki Ekranı — sahip kendi satırını da açabilir. */}
      {permStaff && business && (
        <StaffPermissionsModal
          businessId={business.id}
          staff={permStaff}
          allStaff={data ?? []}
          // Sunucu kendi yetkisini düzenlemeyi reddediyor (yetki yükselme
          // deliği); sahip bu kısıtın dışında. Ekranı da aynı kurala uydur.
          readOnly={!canManagePermissions || (!isOwner && permStaff.id === myStaffId)}
          onClose={() => setPermStaffId(null)}
        />
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Personeli Düzenle' : 'Yeni Personel'}
        size="sm"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Ad"
              value={form.firstName}
              onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
            />
            <Input
              label="Soyad"
              value={form.lastName}
              onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-1.5">Bio (isteğe bağlı)</label>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
              className="w-full p-3 rounded-lg border border-border-soft text-sm focus:border-primary focus:outline-none resize-none"
            />
          </div>
          {!editing && (
            <div className="bg-primary-50/40 border border-primary/20 rounded-lg p-3 space-y-3">
              <p className="text-xs text-primary font-semibold uppercase tracking-wider">
                Personel Hesabı (isteğe bağlı)
              </p>
              <p className="text-xs text-ink-dim">
                E-posta verirsen personel için bir hesap oluşturulur ve geçici şifre üretilir.
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <Input
                  label="E-posta"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="personel@ornek.com"
                />
                <Input
                  label="Telefon"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+90 5XX XXX XX XX"
                />
              </div>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-ink-mid mb-2">
              Hizmetler <span className="text-danger">*</span>
            </label>
            {!services || services.length === 0 ? (
              <p className="text-sm text-ink-dim">Önce hizmet eklemelisiniz.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {(services ?? []).filter((sv) => (sv as any).isActive !== false).map((sv) => (
                  <label
                    key={sv.id}
                    className={cn(
                      'flex items-center gap-2 p-3 rounded-lg border cursor-pointer text-sm transition-colors',
                      form.serviceIds.includes(sv.id)
                        ? 'bg-primary-50 border-primary text-primary'
                        : 'border-border-soft hover:border-primary/40',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={form.serviceIds.includes(sv.id)}
                      onChange={() => toggleService(sv.id)}
                    />
                    {sv.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          {formError && (
            <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{formError}</p>
          )}
          <div className="flex gap-3 pt-1">
            <Button variant="ghost" onClick={() => setModalOpen(false)} className="flex-1">İptal</Button>
            <Button onClick={handleSubmit} loading={submitting} className="flex-1">
              {editing ? 'Güncelle' : 'Oluştur'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Geçici Şifre Modal */}
      <Modal
        open={!!credModal}
        onClose={() => setCredModal(null)}
        title="Personel Hesabı Oluşturuldu"
        size="sm"
      >
        {credModal && (
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-900">
              <p className="font-semibold mb-1">Bu şifreyi şimdi kopyala</p>
              <p className="text-xs">Pencere kapandıktan sonra bir daha gösterilmeyecek. Personel ilk girişte değiştirecek.</p>
            </div>
            <div>
              <p className="text-xs text-ink-dim mb-1">E-posta</p>
              <div className="bg-surface-low border border-border-soft rounded-lg px-3 py-2.5 font-mono text-sm select-all">
                {credModal.email}
              </div>
            </div>
            <div>
              <p className="text-xs text-ink-dim mb-1">Geçici Şifre</p>
              <div className="flex gap-2">
                <div className="flex-1 bg-surface-low border border-border-soft rounded-lg px-3 py-2.5 font-mono text-base font-semibold select-all">
                  {credModal.tempPassword}
                </div>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(credModal.tempPassword)}
                  className="px-3 rounded-lg border border-border-soft hover:bg-surface-low text-sm"
                  title="Kopyala"
                >
                  Kopyala
                </button>
              </div>
            </div>
            <Button onClick={() => setCredModal(null)} fullWidth>Tamam</Button>
          </div>
        )}
      </Modal>

      {/* Delete Confirm */}
      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Personeli Sil" size="sm">
        <p className="text-sm text-ink-mid mb-6">Bu personeli silmek istediğinize emin misiniz?</p>
        {deleteError && (
          <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">
            {deleteError}
          </p>
        )}
        <div className="flex gap-3">
          <Button variant="ghost" disabled={deleting} onClick={() => setDeleteId(null)} className="flex-1">İptal</Button>
          <Button variant="danger" loading={deleting} onClick={() => deleteId && handleDelete(deleteId)} className="flex-1">Sil</Button>
        </div>
      </Modal>
    </div>
  );
}
