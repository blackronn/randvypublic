'use client';
/**
 * Borç Takibi
 *
 * Borç = adisyon toplamı − iptal edilmemiş tahsilatlar. Tahsilat alındığında
 * kayıt `checkout_payments`'a yazılır, dolayısıyla kasa raporuna TAHSİLAT
 * TARİHİNDE düşer ve satış geliriyle mükerrer sayılmaz.
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { useOwnedBusiness } from '@/hooks/useOwnedBusiness';
import { PanelHeader } from '@/components/business/PanelHeader';
import { useMyPermissions } from '@/hooks/useMyPermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { PanelErrorBox } from '@/components/business/PanelErrorBox';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { Pencil, Trash2 } from '@/components/icons';
import { apiMessage, cn } from '@/lib/utils';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABEL,
  type PaymentMethod,
  formatDay,
  money,
  parseAmountToKurus,
} from '@/lib/panel-finance';

interface Debtor {
  key: string;
  manualCustomerId: string | null;
  customerId: string | null;
  name: string;
  phone: string | null;
  debt: number;
  lastActivityAt: string;
  checkoutCount: number;
}

interface DebtorListResponse {
  debtors: Debtor[];
  totalDebt: number;
}

interface DebtCheckout {
  id: string;
  total: number;
  checkedOutAt: string;
  serviceName: string | null;
  /** Adisyon notu — borca dair serbest açıklama, sonradan düzenlenebilir. */
  notes: string | null;
  paidAmount: number;
  dueAmount: number;
  items: Array<{ id: string; nameSnapshot: string; unitPrice: number; quantity: number; discount: number }>;
  payments: Array<{ id: string; amount: number; method: PaymentMethod; paidAt: string; note: string | null }>;
}

interface DebtDetailResponse {
  checkouts: DebtCheckout[];
  totalDebt: number;
  totalPaid: number;
}

/** Bir borçluyu API'nin beklediği sorgu/gövde alanlarına çevirir. */
function debtorParams(debtor: Debtor): Record<string, string> {
  if (debtor.manualCustomerId) return { manualCustomerId: debtor.manualCustomerId };
  if (debtor.customerId) return { customerId: debtor.customerId };
  // Kaydı olmayan misafir: borç tek adisyona bağlı, anahtar "c:<checkoutId>".
  return { checkoutId: debtor.key.slice(2) };
}

export default function DebtsPage() {
  const { data: business } = useOwnedBusiness();
  const businessId = business?.id;
  const [selected, setSelected] = useState<Debtor | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['biz-debts', businessId],
    queryFn: () =>
      api
        .get<{ data: DebtorListResponse }>(`/api/businesses/${businessId}/debts`)
        .then(unwrap),
    enabled: !!businessId,
  });

  const debtors = data?.debtors ?? [];

  return (
    <div className="p-6 sm:p-8 max-w-4xl">
      <PanelHeader
        title="Borç Takibi"
        subtitle="Ödenmemiş adisyonlar ve tahsilat kaydı"
      />

      <div className="bg-white rounded-xl border border-border-soft p-5 mb-5">
        <p className="text-xs text-ink-dim">Toplam açık borç</p>
        <p className="text-3xl font-bold mt-1 text-danger">
          {isLoading ? '—' : money(data?.totalDebt ?? 0)}
        </p>
        <p className="text-xs text-ink-dim mt-1">{debtors.length} müşteri</p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <PanelErrorBox message="Borç listesi yüklenemedi." onRetry={() => void refetch()} />
      ) : debtors.length === 0 ? (
        <div className="bg-white rounded-xl border border-border-soft p-12 text-center text-ink-dim">
          Açık borcu olan müşteri yok.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-border-soft divide-y divide-border-soft">
          {debtors.map((debtor) => (
            <button
              key={debtor.key}
              type="button"
              onClick={() => setSelected(debtor)}
              className="w-full flex items-center gap-3 p-4 text-left hover:bg-surface-low/50"
            >
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{debtor.name}</p>
                <p className="text-xs text-ink-dim mt-0.5">
                  {debtor.phone ? `${debtor.phone} · ` : ''}
                  {debtor.checkoutCount} adisyon · son işlem{' '}
                  {formatDay(debtor.lastActivityAt)}
                </p>
              </div>
              <span className="text-lg font-bold text-danger shrink-0">
                {money(debtor.debt)}
              </span>
            </button>
          ))}
        </div>
      )}

      {selected && businessId && (
        <DebtorDetailModal
          businessId={businessId}
          debtor={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

// ─── Detay + tahsilat ────────────────────────────────────────────────────────

function DebtorDetailModal({
  businessId,
  debtor,
  onClose,
}: {
  businessId: string;
  debtor: Debtor;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { can } = useMyPermissions();
  // Tahsilat almak ile alinmis tahsilati geri almak ayri anahtarlar.
  const canCollect = can(PERMISSIONS.DEBTS_COLLECT);
  const canCancelPayment = can(PERMISSIONS.DEBTS_PAYMENT_CANCEL);
  const params = debtorParams(debtor);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['biz-debt-detail', businessId, debtor.key],
    queryFn: () =>
      api
        .get<{ data: DebtDetailResponse }>(`/api/businesses/${businessId}/debts/detail`, {
          params,
        })
        .then(unwrap),
  });

  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  /** Notu düzenlenen adisyon ve taslak metni. */
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);

  const remaining = data?.totalDebt ?? debtor.debt;

  const collect = async () => {
    const kurus = parseAmountToKurus(amount);
    if (kurus <= 0) {
      setError('Geçerli bir tutar girin.');
      return;
    }
    if (kurus > remaining) {
      setError(`Tahsilat kalan borçtan fazla olamaz (kalan: ${money(remaining)}).`);
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`/api/businesses/${businessId}/debts/collect`, {
        ...params,
        amount: kurus,
        method,
        note: note.trim() || undefined,
      });
      setAmount('');
      setNote('');
      setSuccess('Tahsilat kaydedildi.');
      await Promise.all([
        refetch(),
        qc.invalidateQueries({ queryKey: ['biz-debts', businessId] }),
        qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] }),
        qc.invalidateQueries({ queryKey: ['checkouts', businessId] }),
      ]);
    } catch (err) {
      setError(apiMessage(err, 'Tahsilat kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  /**
   * Yanlış girilen tahsilatı geri alır. Satır silinmez; `isCancelled` işaretlenir,
   * böylece geçmiş kasa raporları yeniden hesaplanabilir kalır.
   */
  const cancelPayment = async (paymentId: string, amount: number) => {
    const confirmed = window.confirm(
      `${money(amount)} tutarındaki tahsilat iptal edilecek ve borç yeniden açılacak. ` +
        'Devam edilsin mi?',
    );
    if (!confirmed) return;

    setCancellingId(paymentId);
    setError('');
    setSuccess('');
    try {
      await api.delete(`/api/businesses/${businessId}/debts/payments/${paymentId}`);
      setSuccess('Tahsilat iptal edildi.');
      await Promise.all([
        refetch(),
        qc.invalidateQueries({ queryKey: ['biz-debts', businessId] }),
        qc.invalidateQueries({ queryKey: ['biz-cash-report', businessId] }),
        qc.invalidateQueries({ queryKey: ['checkouts', businessId] }),
      ]);
    } catch (err) {
      setError(apiMessage(err, 'Tahsilat iptal edilemedi.'));
    } finally {
      setCancellingId(null);
    }
  };

  /**
   * Adisyon notunu kaydeder. Not adisyonun kendi `notes` alanında tutulur;
   * tutarlar değişmediği için borç ve kasa raporu etkilenmez.
   */
  const saveNote = async (checkoutId: string) => {
    setNoteSaving(true);
    setError('');
    try {
      await api.patch(`/api/businesses/${businessId}/checkouts/${checkoutId}`, {
        notes: noteDraft.trim() || null,
      });
      setNoteEditId(null);
      setNoteDraft('');
      await refetch();
    } catch (err) {
      setError(apiMessage(err, 'Not kaydedilemedi.'));
    } finally {
      setNoteSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={debtor.name} size="lg">
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : isError || !data ? (
        <PanelErrorBox message="Borç detayı yüklenemedi." onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-surface-low rounded-lg p-4">
              <p className="text-xs text-ink-dim">Kalan borç</p>
              <p className="text-2xl font-bold text-danger mt-0.5">{money(data.totalDebt)}</p>
            </div>
            <div className="bg-surface-low rounded-lg p-4">
              <p className="text-xs text-ink-dim">Tahsil edilen</p>
              <p className="text-2xl font-bold text-success mt-0.5">{money(data.totalPaid)}</p>
            </div>
          </div>

          {/* Tahsilat formu — yalnızca tahsilat yetkisi olana açılır. */}
          {canCollect && (
          <div className="border border-border-soft rounded-lg p-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">
              Tahsilat Al
            </h4>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center bg-white border border-border-soft rounded-lg px-3 focus-within:border-primary flex-1 min-w-[160px]">
                <span className="text-ink-dim mr-1.5">₺</span>
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                  className="flex-1 py-2.5 text-sm bg-transparent outline-none"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAmount((data.totalDebt / 100).toFixed(2))}
                disabled={data.totalDebt <= 0}
              >
                Tamamı
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {PAYMENT_METHODS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setMethod(item)}
                  className={cn(
                    'py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors',
                    method === item
                      ? 'bg-primary border-primary text-white'
                      : 'bg-white border-border-soft text-ink-mid hover:border-primary/40',
                  )}
                >
                  {PAYMENT_METHOD_LABEL[item]}
                </button>
              ))}
            </div>

            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Not (isteğe bağlı)"
              className="h-11 w-full rounded-lg border border-border-soft bg-white px-3 text-sm focus:border-primary focus:outline-none"
            />

            {error && <p className="text-sm text-danger bg-red-50 px-3 py-2 rounded-lg">{error}</p>}
            {success && (
              <p className="text-sm text-success bg-green-50 px-3 py-2 rounded-lg">{success}</p>
            )}

            <Button
              fullWidth
              onClick={() => void collect()}
              loading={saving}
              disabled={data.totalDebt <= 0}
            >
              Tahsilatı Kaydet
            </Button>
            <p className="text-xs text-ink-dim">
              Tahsilat, borcu olan adisyonlara eskiden yeniye doğru dağıtılır ve kasa raporuna
              bugünün tarihiyle girer.
            </p>
          </div>
          )}

          {/* Adisyon geçmişi */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-dim mb-2">
              Adisyonlar
            </h4>
            <div className="space-y-2">
              {data.checkouts.map((checkout) => (
                <div key={checkout.id} className="border border-border-soft rounded-lg p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {checkout.items.length > 0
                          ? checkout.items.map((item) => item.nameSnapshot).join(' + ')
                          : checkout.serviceName || 'Satış'}
                      </p>
                      <p className="text-xs text-ink-dim mt-0.5">
                        {formatDay(checkout.checkedOutAt)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold">{money(checkout.total)}</p>
                      {checkout.dueAmount > 0 ? (
                        <Badge variant="neutral" className="mt-1">
                          Kalan {money(checkout.dueAmount)}
                        </Badge>
                      ) : (
                        <Badge variant="success" className="mt-1">Ödendi</Badge>
                      )}
                    </div>
                  </div>

                  {checkout.payments.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-border-soft space-y-1">
                      {checkout.payments.map((payment) => (
                        <div
                          key={payment.id}
                          className="flex items-center justify-between text-xs text-ink-dim"
                        >
                          <span className="min-w-0 truncate">
                            {formatDay(payment.paidAt)} ·{' '}
                            {PAYMENT_METHOD_LABEL[payment.method] ?? payment.method}
                            {payment.note ? ` · ${payment.note}` : ''}
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span className="text-success font-medium">
                              +{money(payment.amount)}
                            </span>
                            {canCancelPayment && (
                              <button
                                type="button"
                                onClick={() => void cancelPayment(payment.id, payment.amount)}
                                disabled={cancellingId !== null}
                                title="Tahsilatı iptal et"
                                aria-label="Tahsilatı iptal et"
                                className="p-1 rounded text-ink-dim hover:text-danger hover:bg-red-50 disabled:opacity-50"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Adisyon notu — borca dair açıklama sonradan eklenebilir. */}
                  <div className="mt-2 pt-2 border-t border-border-soft">
                    {noteEditId === checkout.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          rows={2}
                          placeholder="Borç notu"
                          className="w-full rounded-lg border border-border-soft bg-white px-3 py-2 text-sm focus:border-primary focus:outline-none"
                        />
                        <div className="flex justify-end gap-3">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setNoteEditId(null);
                              setNoteDraft('');
                            }}
                          >
                            Vazgeç
                          </Button>
                          <Button
                            size="sm"
                            loading={noteSaving}
                            onClick={() => void saveNote(checkout.id)}
                          >
                            Kaydet
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setNoteEditId(checkout.id);
                          setNoteDraft(checkout.notes ?? '');
                        }}
                        className="flex w-full items-start gap-2 text-left text-xs hover:opacity-80"
                      >
                        <Pencil size={13} className="mt-0.5 shrink-0 text-primary" />
                        <span className={checkout.notes ? 'text-ink-mid' : 'text-primary'}>
                          {checkout.notes || 'Not ekle'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
