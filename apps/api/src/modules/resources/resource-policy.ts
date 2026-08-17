/**
 * Kaynak (oda / kabin / ekipman) tahsis karari.
 *
 * Bu modul SAF: veritabanina dokunmaz, dogrudan test edilir. Randevu
 * olusturma ve erteleme yollarinin hepsi ayni karari buradan alir; okuma
 * (musaitlik) ve yazma (randevu olusturma) farkli sonuc uretemesin diye.
 */

export interface TimeRange {
  startTime: Date;
  endTime: Date;
}

export interface ResourceCandidate {
  id: string;
  name: string;
  /** Ayni anda kac randevu barindirabilir. */
  capacity: number;
}

export interface ExistingAllocation {
  resourceId: string;
  startTime: Date;
  endTime: Date;
}

export interface Blackout {
  resourceId: string;
  startsAt: Date;
  endsAt: Date;
}

/** Iki zaman araligi kesisiyor mu? Sinirda bitisme cakisma sayilmaz. */
export function overlaps(a: TimeRange, b: { startTime: Date; endTime: Date }): boolean {
  return !(a.endTime <= b.startTime || a.startTime >= b.endTime);
}

export interface AllocationInput {
  range: TimeRange;
  /** Hizmetin kullanabilecegi kaynaklar. Bos ise hizmet kaynak gerektirmez. */
  candidates: ResourceCandidate[];
  /** Ayni araliga denk gelen mevcut tahsisler. */
  allocations: ExistingAllocation[];
  /** Bakim / kullanim disi donemleri. */
  blackouts: Blackout[];
}

export type AllocationResult =
  /** Hizmet kaynak gerektirmiyor. */
  | { kind: 'NOT_REQUIRED' }
  /** Tahsis edilecek kaynak. */
  | { kind: 'ALLOCATED'; resourceId: string }
  /** Tum adaylar dolu veya bakimda. */
  | { kind: 'UNAVAILABLE'; reason: string };

/**
 * Musait bir kaynak secer.
 *
 * Aday sirasi korunur: isletme siralamayi kendi belirledigi icin "once 1
 * numarali odayi doldur" davranisi beklenir. Kapasitesi dolmamis ilk aday
 * secilir.
 */
export function allocateResource(input: AllocationInput): AllocationResult {
  if (input.candidates.length === 0) return { kind: 'NOT_REQUIRED' };

  const blockedByMaintenance: string[] = [];

  for (const candidate of input.candidates) {
    const inMaintenance = input.blackouts.some(
      (blackout) =>
        blackout.resourceId === candidate.id &&
        overlaps(input.range, { startTime: blackout.startsAt, endTime: blackout.endsAt }),
    );
    if (inMaintenance) {
      blockedByMaintenance.push(candidate.name);
      continue;
    }

    const used = input.allocations.filter(
      (allocation) =>
        allocation.resourceId === candidate.id && overlaps(input.range, allocation),
    ).length;

    if (used < candidate.capacity) {
      return { kind: 'ALLOCATED', resourceId: candidate.id };
    }
  }

  // Sebebi ayirt etmek onemli: "hepsi bakimda" ile "hepsi dolu" isletmeci icin
  // tamamen farkli iki durum.
  const allBlocked = blockedByMaintenance.length === input.candidates.length;
  return {
    kind: 'UNAVAILABLE',
    reason: allBlocked
      ? `Gerekli ekipman bu saatte bakımda (${blockedByMaintenance.join(', ')})`
      : 'Bu saatte uygun oda/ekipman yok',
  };
}
