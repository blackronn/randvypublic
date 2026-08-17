'use client';
/**
 * Raporlar > Masraflar
 *
 * Mobil paneldeki `masraflar.tsx` ekranının web karşılığı. Aynı uçları
 * kullanır, dolayısıyla iki panelde de aynı kayıtlar ve aynı toplam görünür.
 *
 * Silme yerine iptal (soft delete) uygulanır: geçmiş kasa raporlarının yeniden
 * hesaplanabilir kalması için kayıt veritabanından kaldırılmaz.
 */
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelHeader } from '@/components/business/PanelHeader';
import { DatePresetFilter } from '@/components/business/DatePresetFilter';
import { Modal } from '@/components/ui/Modal';
import { DateField } from '@/components/ui/DateField';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Pencil, Plus, Trash2 } from '@/components/icons';
import { resolveImageUrl } from '@/lib/resolve-url';
import { apiMessage, cn } from '@/lib/utils';
import {
  DATE_PRESETS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABEL,
  type DatePresetKey,
  type PaymentMethod,
  formatDay,
  isoDate,
  money,
  parseAmountToKurus,
  presetRange,
} from '@/lib/panel-finance';

interface ExpenseCategory {
  id: string;
  name: string;
  isCustom: boolean;
}

interface Expense {
  id: string;
  description: string;
  amount: number;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  notes: string | null;
  receiptUrl: string | null;
  isCancelled: boolean;
  category: { id: string; name: string } | null;
  staff: { id: string; firstName: string; lastName: string } | null;
}

interface ExpenseListResponse {
  expenses: Expense[];
  total: number;
}

const emptyForm = {
  description: '',
  amount: '',
  expenseDate: isoDate(new Date()),
  paymentMethod: 'CASH' as PaymentMethod,
  categoryId: '',
  staffId: '',
  notes: '',
  receiptUrl: '' as string,
};

export default function ExpensesPage() {
  const { data: business } = useOwnedBusiness();
  const { can } = useMyPermissions();
  const qc = useQueryClient();
  const businessId = business?.id;

  // Gorme ile yapma ayri anahtarlar: liste acilir ama ekleme/iptal yetkiye bagli.
  const canManage = can(PERMISSIONS.EXPENSES_MANAGE);
  const canCancel = can(PERMISSIONS.EXPENSES_CANCEL);
  const canManageCategories = can(PERMISSIONS.EXPENSES_CATEGORIES_MANAGE);

  const [preset, setPreset] = useState<DatePresetKey>('thisMonth');
  const range = useMemo(() => presetRange(preset), [preset]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const expensesQuery = useQuery({
    queryKey: ['biz-expenses', businessId, range.from, range.to],
    queryFn: () =>
      api
        .get<{ data: ExpenseListResponse }>(`/api/businesses/${businessId}/expenses`, {
          params: { from: range.from, to: range.to },
        })
        .then(unwrap),
    enabled: !!businessId,
  });

  const categoriesQuery = useQuery({
    queryKey: ['biz-expense-categories', businessId],
    queryFn: () =>
      api
        .get<{ data: { categories: ExpenseCategory[] } }>(
          `/api/businesses/${businessId}/expenses/categories`,
        )
        .then(unwrap),
    enabled: !!businessId,
  });

  const expenses = expensesQuery.data?.expenses ?? [];
  const categories = categoriesQuery.data?.categories ?? [];

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setEditing(expense);
    setFormOpen(true);
  };

  /** Masrafı iptal eder. Kayıt silinmez; yalnızca raporlardan düşer. */
  const cancelExpense = async (expense: Expense) => {
    if (!businessId) return;
    const confirmed = window.confirm(
      `"${expense.description}" masrafı iptal edilecek ve kasa raporundan düşecek. ` +
        'Kayıt geçmişte kalır. Devam edilsin mi?',
    );
    if (!confirmed) return;

    setCancellingId(expense.id);
    setListError(null);
    try {
      await api.delete(`/api/businesses/${businessId}/expenses/${expense.id}`);
      await qc.invalidateQueries({ queryKey: ['biz-expenses', businessId] });
      await qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] });
    } catch (error) {
      setListError(apiMessage(error, 'Masraf iptal edilemedi.'));
    } finally {
      setCancellingId(null);
    }
  };

  const rangeLabel = DATE_PRESETS.find((item) => item.key === preset)?.label ?? '';

  return (
    <div className="p-6 sm:p-8 max-w-5xl">
      <PanelHeader
        title="Masraflar"
        subtitle="İşletme giderlerini kaydet, kasa raporuna otomatik yansısın"
        right={
          canManage ? (
            <Button size="sm" onClick={openCreate} disabled={!businessId}>
              <Plus size={16} /> Masraf Ekle
            </Button>
          ) : undefined
        }
      />

      <DatePresetFilter value={preset} onChange={setPreset} className="mb-5" />

      <div className="bg-white rounded-xl border border-border-soft p-5 mb-5">
        <p className="text-xs text-ink-dim">{rangeLabel} toplam masraf</p>
        <p className="text-3xl font-bold mt-1 text-danger">
          {expensesQuery.isLoading ? '—' : money(expensesQuery.data?.total ?? 0)}
        </p>
        <p className="text-xs text-ink-dim mt-1">
          {expenses.length} kayıt · {formatDay(range.from)} – {formatDay(range.to)}
        </p>
      </div>

      {listError && (
        <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg mb-4">{listError}</p>
      )}

      {expensesQuery.isLoading ? (
        <Skeleton className="h-72" />
      ) : expensesQuery.isError ? (
        <PanelErrorBox
          message="Masraflar yüklenemedi."
          onRetry={() => void expensesQuery.refetch()}
        />
      ) : expenses.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center">
          <p className="text-ink-dim">Bu tarih aralığında masraf kaydı yok.</p>
          <Button size="sm" variant="outline" className="mt-4" onClick={openCreate}>
            İlk masrafı ekle
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead className="text-xs uppercase text-ink-dim bg-surface-low">
              <tr>
                <th className="text-left p-3">Tarih</th>
                <th className="text-left p-3">Açıklama</th>
                <th className="text-left p-3">Kategori</th>
                <th className="text-left p-3">Personel</th>
                <th className="text-left p-3">Ödeme</th>
                <th className="text-right p-3">Tutar</th>
                <th className="text-right p-3">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {expenses.map((expense) => (
                <tr key={expense.id} className="hover:bg-surface-low/40">
                  <td className="p-3 whitespace-nowrap text-ink-mid">
                    {formatDay(expense.expenseDate)}
                  </td>
                  <td className="p-3">
                    <p className="font-medium">{expense.description}</p>
                    {expense.notes && (
                      <p className="text-xs text-ink-dim mt-0.5">{expense.notes}</p>
                    )}
                    {expense.receiptUrl && (
                      <a
                        href={resolveImageUrl(expense.receiptUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        Fiş / faturayı gör
                      </a>
                    )}
                  </td>
                  <td className="p-3">
                    {expense.category ? (
                      <Badge variant="neutral">{expense.category.name}</Badge>
                    ) : (
                      <span className="text-ink-dim">—</span>
                    )}
                  </td>
                  <td className="p-3 text-ink-mid">
                    {expense.staff
                      ? `${expense.staff.firstName} ${expense.staff.lastName}`
                      : '—'}
                  </td>
                  <td className="p-3 text-ink-mid">
                    {PAYMENT_METHOD_LABEL[expense.paymentMethod] ?? expense.paymentMethod}
                  </td>
                  <td className="p-3 text-right font-semibold">{money(expense.amount)}</td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openEdit(expense)}
                          aria-label="Masrafı düzenle"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-primary/10 hover:text-primary"
                        >
                          <Pencil size={16} />
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => void cancelExpense(expense)}
                          disabled={cancellingId === expense.id}
                          aria-label="Masrafı iptal et"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-dim hover:bg-red-50 hover:text-danger disabled:opacity-50"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formOpen && businessId && (
        <ExpenseFormModal
          businessId={businessId}
          categories={categories}
          staff={business?.staff ?? []}
          expense={editing}
          canManageCategories={canManageCategories}
          onClose={() => setFormOpen(false)}
          onSaved={async () => {
            setFormOpen(false);
            await Promise.all([
              qc.invalidateQueries({ queryKey: ['biz-expenses', businessId] }),
              qc.invalidateQueries({ queryKey: ['biz-expense-categories', businessId] }),
              qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] }),
            ]);
          }}
        />
      )}
    </div>
  );
}

// ─── Form ────────────────────────────────────────────────────────────────────

function ExpenseFormModal({
  businessId,
  categories,
  staff,
  expense,
  canManageCategories,
  onClose,
  onSaved,
}: {
  businessId: string;
  categories: ExpenseCategory[];
  staff: Array<{ id: string; firstName: string; lastName: string }>;
  expense: Expense | null;
  canManageCategories: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState(() =>
    expense
      ? {
          description: expense.description,
          amount: (expense.amount / 100).toFixed(2),
          expenseDate: expense.expenseDate.slice(0, 10),
          paymentMethod: expense.paymentMethod,
          categoryId: expense.category?.id ?? '',
          staffId: expense.staff?.id ?? '',
          notes: expense.notes ?? '',
          receiptUrl: expense.receiptUrl ?? '',
        }
      : { ...emptyForm },
  );
  const [newCategory, setNewCategory] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const createCategory = async () => {
    const name = newCategory.trim();
    if (name.length < 2) {
      setError('Kategori adı en az 2 karakter olmalı.');
      return;
    }
    setCreatingCategory(true);
    setError('');
    try {
      const res = await api.post<{ data: { category: ExpenseCategory } }>(
        `/api/businesses/${businessId}/expenses/categories`,
        { name },
      );
      const created = unwrap(res).category;
      await qc.invalidateQueries({ queryKey: ['biz-expense-categories', businessId] });
      set('categoryId', created.id);
      setNewCategory('');
    } catch (err) {
      setError(apiMessage(err, 'Kategori eklenemedi.'));
    } finally {
      setCreatingCategory(false);
    }
  };

  const uploadReceipt = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // aynı dosya tekrar seçilebilsin
    if (!file) return;

    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/api/upload/image?type=expense', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = ((res.data?.data ?? res.data) as { url?: string })?.url;
      if (url) set('receiptUrl', url);
      else setError('Belge yüklendi ama adres alınamadı.');
    } catch (err) {
      setError(apiMessage(err, 'Belge yüklenemedi.'));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    const amount = parseAmountToKurus(form.amount);
    if (!form.description.trim()) {
      setError('Açıklama girin.');
      return;
    }
    if (amount <= 0) {
      setError('Geçerli bir tutar girin.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expenseDate)) {
      setError('Geçerli bir tarih seçin.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = {
        description: form.description.trim(),
        amount,
        expenseDate: form.expenseDate,
        paymentMethod: form.paymentMethod,
        categoryId: form.categoryId || null,
        staffId: form.staffId || null,
        notes: form.notes.trim() || null,
        receiptUrl: form.receiptUrl || null,
      };
      if (expense) {
        await api.patch(`/api/businesses/${businessId}/expenses/${expense.id}`, payload);
      } else {
        await api.post(`/api/businesses/${businessId}/expenses`, {
          ...payload,
          categoryId: payload.categoryId ?? undefined,
          staffId: payload.staffId ?? undefined,
          notes: payload.notes ?? undefined,
          receiptUrl: payload.receiptUrl ?? undefined,
        });
      }
      await onSaved();
    } catch (err) {
      setError(apiMessage(err, expense ? 'Masraf güncellenemedi.' : 'Masraf eklenemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={expense ? 'Masrafı Düzenle' : 'Yeni Masraf'}>
      <div className="space-y-4">
        <Field label="Açıklama">
          <input
            autoFocus
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Örn. Elektrik faturası"
            className={inputClass}
          />
        </Field>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Tutar">
            <div className="flex items-center bg-white border border-border-soft rounded-lg px-3 focus-within:border-primary">
              <span className="text-ink-dim mr-1.5">₺</span>
              <input
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => set('amount', e.target.value)}
                placeholder="0,00"
                className="flex-1 py-2.5 text-sm bg-transparent outline-none"
              />
            </div>
          </Field>

          <Field label="Tarih">
            <DateField
              value={form.expenseDate}
              onChange={(e) => set('expenseDate', e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Ödeme Yöntemi">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PAYMENT_METHODS.map((method) => {
              const active = form.paymentMethod === method;
              return (
                <button
                  key={method}
                  type="button"
                  onClick={() => set('paymentMethod', method)}
                  className={cn(
                    'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                    active
                      ? 'bg-primary border-primary text-white'
                      : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                  )}
                >
                  {PAYMENT_METHOD_LABEL[method]}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Kategori">
          <select
            value={form.categoryId}
            onChange={(e) => set('categoryId', e.target.value)}
            className={inputClass}
          >
            <option value="">Kategorisiz</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
                {category.isCustom ? ' (özel)' : ''}
              </option>
            ))}
          </select>
          {canManageCategories && (
            <div className="flex gap-2 mt-2">
              <input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Yeni kategori adı"
                className={cn(inputClass, 'flex-1')}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => void createCategory()}
                loading={creatingCategory}
                disabled={newCategory.trim().length < 2}
              >
                Ekle
              </Button>
            </div>
          )}
        </Field>

        {staff.length > 0 && (
          <Field label="Personel (isteğe bağlı)">
            <select
              value={form.staffId}
              onChange={(e) => set('staffId', e.target.value)}
              className={inputClass}
            >
              <option value="">Belirtilmedi</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.firstName} {person.lastName}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Not (isteğe bağlı)">
          <textarea
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            rows={2}
            placeholder="Ek açıklama…"
            className={cn(inputClass, 'h-auto py-2.5 resize-none')}
          />
        </Field>

        <Field label="Fiş / Fatura (isteğe bağlı)">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={(e) => void uploadReceipt(e)}
            className="hidden"
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => fileRef.current?.click()}
              loading={uploading}
            >
              {form.receiptUrl ? 'Belgeyi değiştir' : 'Belge yükle'}
            </Button>
            {form.receiptUrl && (
              <>
                <a
                  href={resolveImageUrl(form.receiptUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-primary hover:underline"
                >
                  Görüntüle
                </a>
                <button
                  type="button"
                  onClick={() => set('receiptUrl', '')}
                  className="text-sm text-danger hover:underline"
                >
                  Kaldır
                </button>
              </>
            )}
          </div>
        </Field>

        {error && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{error}</p>}

        <div className="flex gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Vazgeç
          </Button>
          <Button onClick={() => void save()} loading={saving} fullWidth>
            {expense ? 'Değişiklikleri Kaydet' : 'Masrafı Kaydet'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Ortak parçalar ──────────────────────────────────────────────────────────

const inputClass =
  'h-11 w-full rounded-lg border border-border-soft bg-white px-3 text-sm text-ink ' +
  'placeholder:text-ink-dim focus:border-primary focus:outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">
        {label}
      </label>
      {children}
    </div>
  );
}

