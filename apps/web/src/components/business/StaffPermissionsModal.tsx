'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Search } from '@/components/icons';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { usePermissionCatalog } from '@/hooks/usePermissionCatalog';
import { groupCheckState, OWNER_LOCKED_PERMISSIONS } from '@/lib/permissions';
import type { BusinessStaff } from '@/types';

interface Props {
  businessId: string;
  staff: BusinessStaff;
  /** Kopyalama kaynagi olarak sunulacak diger personel. */
  allStaff: BusinessStaff[];
  /** Salt okunur mod: yetkileri gorur ama degistiremez. */
  readOnly?: boolean;
  onClose: () => void;
}

/**
 * YETKI EKRANI.
 *
 * Katalog sunucudan gelir (GET /api/staff-permissions); burada etiket veya
 * aciklama tutulmaz. Mevcut degerler personel listesindeki `permissions`
 * alanindan okunur.
 *
 * ISLETME SAHIBI ICIN DE ACILIR. Sahip kullanmadigi ekranlari kapatip paneli
 * sadelestirebiliyor. Iki ozel kural var:
 *  - Sahibin kayitli listesi BOSSA "kisit yok" demektir; ekran butun kutucuklar
 *    ISARETLI acilir. Bos listeyi "hepsi kapali" cizmek yanlis olurdu.
 *  - `ownerLocked` anahtarlari sahipte isaretli ve devre disidir; kaydederken
 *    de listeye zorla eklenir. Kaldirilabilseydi sahip yetki ekranina bir daha
 *    giremezdi; sunucu zaten 400 doner (assertCanGrant).
 * Bu kurallarin ikisi de YALNIZCA hedef sahipken gecerli, diger personelde
 * kutucuklar normaldir.
 */
export function StaffPermissionsModal({
  businessId,
  staff,
  allStaff,
  readOnly = false,
  onClose,
}: Props) {
  const qc = useQueryClient();
  const { data: catalog, isLoading, isError } = usePermissionCatalog();

  const [selected, setSelected] = useState<Set<string>>(() => new Set(staff.permissions ?? []));
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);

  // ── Sahip kurallari ──────────────────────────────────────────────────────
  // Hedef isletme sahibiyse kilitli anahtarlar ve "bos liste = tam yetki"
  // kurali devreye girer. Baska personelde bu blok tamamen sessizdir.
  const ownerTarget = !!staff.isOwner;

  /** Katalogdaki butun anahtarlar (arama filtresinden BAGIMSIZ). */
  const allKeys = useMemo(
    () => (catalog ? catalog.groups.flatMap((g) => g.permissions.map((p) => p.key)) : []),
    [catalog],
  );

  // Kilitli anahtarlarin kaynagi sunucu katalogudur; alan gelmeyen eski bir
  // sunucuda yerel aynaya duseriz (lib/permissions.ts).
  const lockedKeys = useMemo(
    () =>
      ownerTarget
        ? ((catalog?.ownerLocked ?? OWNER_LOCKED_PERMISSIONS) as string[])
        : ([] as string[]),
    [ownerTarget, catalog],
  );
  const isLocked = (key: string) => lockedKeys.includes(key);

  /** Sahibin kayitli listesi bos: hic kisit koymamis, ekran tam yetki gosterir. */
  const ownerUnrestricted = ownerTarget && (staff.permissions ?? []).length === 0;

  // Baska bir personele gecilirse form o kisinin degerleriyle yeniden kurulur.
  const staffId = staff.id;
  const ilkYukleme = useRef(staffId);
  const tohumlandi = useRef(false);
  useEffect(() => {
    if (ilkYukleme.current === staffId) return;
    ilkYukleme.current = staffId;
    tohumlandi.current = false;
    setSelected(new Set(staff.permissions ?? []));
    setCopiedFrom(null);
    setError('');
  }, [staffId, staff.permissions]);

  // Kisitsiz sahipte kutucuklar TAM ISARETLI acilir. Katalog istekle geldigi
  // icin bu ilk deger ancak katalog hazir olunca kurulabiliyor; tohumlandi
  // bayragi kullanicinin sonraki degisikliklerini ezmeyi engelliyor.
  useEffect(() => {
    if (tohumlandi.current || allKeys.length === 0) return;
    tohumlandi.current = true;
    if (ownerUnrestricted) setSelected(new Set(allKeys));
  }, [allKeys, ownerUnrestricted]);

  /**
   * Ekranda ve kaydetmede gecerli olan kume. Sahipte kilitli anahtarlar her
   * zaman iceridedir: kopyalama/varsayilan gibi toplu islemler onlari
   * dusurmesin ve kaydederken sunucudan 400 donmesin diye.
   */
  const effective = useMemo(() => {
    if (lockedKeys.length === 0) return selected;
    return new Set<string>([...selected, ...lockedKeys]);
  }, [selected, lockedKeys]);

  // Kisitsiz sahipte baslangic "hepsi secili"dir; aksi halde ekran acilir
  // acilmaz "kaydedilmemis degisiklik" yazardi.
  const initial = useMemo(() => {
    if (ownerUnrestricted && allKeys.length > 0) return new Set(allKeys);
    const kume = new Set(staff.permissions ?? []);
    lockedKeys.forEach((key) => kume.add(key));
    return kume;
  }, [ownerUnrestricted, allKeys, staff.permissions, lockedKeys]);

  const dirty =
    effective.size !== initial.size || [...effective].some((key) => !initial.has(key));

  // Genel anahtar: butun katalogu acar/kapatir. Kapatma sahipte kilitli
  // anahtarlara dokunmaz.
  const allOn = allKeys.length > 0 && allKeys.every((key) => effective.has(key));
  const toggleAll = () => {
    if (readOnly || allKeys.length === 0) return;
    setSelected(allOn ? new Set(lockedKeys) : new Set(allKeys));
    setCopiedFrom(null);
  };

  // Kopyalanabilecek personel: kendisi degil, sahip degil ve yetki listesi
  // gorulebiliyor olmali. `permissions` alani gelmiyorsa (staff.permissions.view
  // yok) o kisiden kopyalanamaz — bos listeyle yazmak yetkileri silerdi.
  const copySources = allStaff.filter(
    (s) => s.id !== staff.id && !s.isOwner && Array.isArray(s.permissions),
  );

  const groups = useMemo(() => {
    if (!catalog) return [];
    const arama = query.trim().toLocaleLowerCase('tr');
    if (!arama) return catalog.groups;
    return catalog.groups
      .map((g) => ({
        ...g,
        permissions: g.permissions.filter(
          (p) =>
            p.label.toLocaleLowerCase('tr').includes(arama) ||
            p.description.toLocaleLowerCase('tr').includes(arama),
        ),
      }))
      .filter((g) => g.permissions.length > 0);
  }, [catalog, query]);

  const toggle = (key: string) => {
    if (readOnly || isLocked(key)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setCopiedFrom(null);
  };

  const toggleGroup = (keys: string[], hepsiSecili: boolean) => {
    if (readOnly) return;
    setSelected((prev) => {
      const next = new Set(prev);
      // Kilitli anahtar grup anahtariyla da dusurulemez.
      keys.forEach((key) => {
        if (hepsiSecili && !isLocked(key)) next.delete(key);
        else if (!hepsiSecili) next.add(key);
      });
      return next;
    });
    setCopiedFrom(null);
  };

  const toggleCollapse = (group: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });

  // Kopyalama KAYDETMEZ: form doldurulur, kullanici gorup onaylar.
  const copyFrom = (id: string) => {
    const kaynak = copySources.find((s) => s.id === id);
    if (!kaynak) return;
    setSelected(new Set(kaynak.permissions ?? []));
    setCopiedFrom(`${kaynak.firstName} ${kaynak.lastName}`);
    setError('');
  };

  const applyDefaults = () => {
    if (!catalog) return;
    setSelected(new Set(catalog.defaults));
    setCopiedFrom(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      // `effective` gonderilir, `selected` DEGIL: sahipte kilitli anahtarlar
      // govdede bulunmazsa sunucu 400 doner (assertCanGrant) ve kullanici
      // sebebini anlamaz.
      await api.put(`/api/businesses/${businessId}/staff/${staff.id}`, {
        permissions: [...effective],
      });
      await qc.invalidateQueries({ queryKey: ['staff-manage', businessId] });
      onClose();
    } catch (e: any) {
      setError(
        e?.response?.data?.message ?? e?.response?.data?.error ?? 'Yetkiler kaydedilemedi.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`${staff.firstName} ${staff.lastName} — Yetkiler`}
      size="lg"
    >
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}
        </div>
      ) : isError || !catalog ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">
          Yetki listesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.
        </p>
      ) : (
        <div className="space-y-4">
          {readOnly && (
            <p className="rounded-lg border border-border-soft bg-surface-low px-3 py-2 text-sm text-ink-dim">
              Yetkileri görüntülüyorsunuz. Değiştirmek için &quot;Personel yetkilerini düzenler&quot;
              yetkisi gerekir.
            </p>
          )}

          {/* Araclar: arama, kopyalama, varsayilan */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1">
              <label className="mb-1.5 block text-sm font-medium text-ink-mid">Yetki ara</label>
              <div className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Örn. adisyon, kupon, rapor"
                  className="h-10 w-full rounded-lg border border-border-soft pl-9 pr-3 text-sm focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            {!readOnly && (
              <div className="min-w-[190px]">
                <label className="mb-1.5 block text-sm font-medium text-ink-mid">
                  Başka personelden kopyala
                </label>
                <select
                  value=""
                  disabled={copySources.length === 0}
                  onChange={(e) => e.target.value && copyFrom(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-soft bg-white px-3 text-sm focus:border-primary focus:outline-none disabled:opacity-50"
                >
                  <option value="">
                    {copySources.length === 0 ? 'Uygun personel yok' : 'Personel seç…'}
                  </option>
                  {copySources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!readOnly && (
              <Button variant="ghost" size="sm" onClick={applyDefaults} className="h-10">
                Varsayılana dön
              </Button>
            )}

            {!readOnly && (
              <Button variant="ghost" size="sm" onClick={toggleAll} className="h-10">
                {allOn ? 'Tümünü kapat' : 'Tümünü aç'}
              </Button>
            )}
          </div>

          {ownerTarget && (
            <p className="rounded-lg border border-border-soft bg-surface-low px-3 py-2 text-sm text-ink-dim">
              İşletme sahibi olarak varsayılan tüm yetkilere sahipsiniz. Kullanmadığınız
              bölümleri kapatarak paneli sadeleştirebilirsiniz; istediğiniz zaman geri
              açabilirsiniz.
            </p>
          )}

          {copiedFrom && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <b>{copiedFrom}</b> kişisinin yetkileri forma yüklendi. Gözden geçirip
              <b> Kaydet</b>&apos;e basana kadar hiçbir şey değişmez.
            </p>
          )}

          <div className="flex items-center justify-between border-b border-border-soft pb-2 text-sm">
            <span className="text-ink-dim">
              <b className="text-ink">{effective.size}</b> yetki seçili
            </span>
            {dirty && !readOnly && (
              <span className="text-xs font-medium text-amber-700">Kaydedilmemiş değişiklik</span>
            )}
          </div>

          {groups.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-dim">Aramanla eşleşen yetki yok.</p>
          ) : (
            <div className="space-y-3">
              {groups.map((group) => {
                const keys = group.permissions.map((p) => p.key);
                const durum = groupCheckState(keys, effective);
                const acik = !closed.has(group.group);
                return (
                  <div
                    key={group.group}
                    className="overflow-hidden rounded-xl border border-border-soft"
                  >
                    <div className="flex items-center gap-3 bg-surface-low px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCollapse(group.group)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <ChevronDown
                          size={16}
                          className={cn(
                            'shrink-0 text-ink-dim transition-transform',
                            !acik && '-rotate-90',
                          )}
                        />
                        <span className="truncate text-sm font-semibold">{group.group}</span>
                        <span className="shrink-0 text-xs text-ink-dim">
                          {keys.filter((k) => effective.has(k)).length}/{keys.length}
                        </span>
                      </button>
                      <label
                        className={cn(
                          'flex shrink-0 items-center gap-2 text-xs font-medium',
                          readOnly ? 'text-ink-dim' : 'cursor-pointer text-ink-mid',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="accent-primary"
                          disabled={readOnly}
                          checked={durum === 'all'}
                          ref={(el) => {
                            if (el) el.indeterminate = durum === 'some';
                          }}
                          onChange={() => toggleGroup(keys, durum === 'all')}
                        />
                        Tümünü seç
                      </label>
                    </div>

                    {acik && (
                      <div className="divide-y divide-border-soft">
                        {group.permissions.map((p) => {
                          const isSelected = effective.has(p.key);
                          const kilitli = isLocked(p.key);
                          return (
                            <label
                              key={p.key}
                              className={cn(
                                'flex gap-3 px-4 py-3',
                                readOnly || kilitli ? '' : 'cursor-pointer hover:bg-surface-low/60',
                                isSelected && 'bg-primary-50/40',
                              )}
                            >
                              <input
                                type="checkbox"
                                className="mt-0.5 accent-primary"
                                disabled={readOnly || kilitli}
                                checked={isSelected}
                                onChange={() => toggle(p.key)}
                              />
                              <span className="min-w-0">
                                <span className="block text-sm font-medium">{p.label}</span>
                                <span className="mt-0.5 block text-xs leading-relaxed text-ink-dim">
                                  {p.description}
                                </span>
                                {kilitli && (
                                  <span className="mt-1 block text-xs font-medium text-amber-700">
                                    Bu yetki kapatılamaz; kaldırırsanız yetki ekranına bir daha
                                    giremezsiniz.
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>}

          <div className="sticky bottom-0 -mx-5 -mb-5 flex gap-3 border-t border-border-soft bg-white px-5 py-4">
            <Button variant="ghost" onClick={onClose} className="flex-1">
              {readOnly ? 'Kapat' : 'İptal'}
            </Button>
            {!readOnly && (
              <Button onClick={handleSave} loading={saving} disabled={!dirty} className="flex-1">
                Kaydet
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
