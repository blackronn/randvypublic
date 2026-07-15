import { prisma } from '@appointly/database';

/**
 * Telefonu daima +90XXXXXXXXXX formatına dönüştürür.
 * - "0535 555 55 55"  → "+905355555555"
 * - "535 555 55 55"   → "+905355555555"
 * - "+90 535 555..."  → "+905355555555"
 * - "90535..."        → "+905355555555"
 * Boş/null girdi → aynen döner.
 */
export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (trimmed.startsWith('+')) return '+' + digits;
  if (digits.startsWith('00') && digits.length > 11) return '+' + digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = '90' + digits;
  return '+' + digits;
}

/** Karşılaştırma için: prefix yok, sadece son 10 rakam */
export function bareDigits(phone?: string | null): string {
  if (!phone) return '';
  const normalized = normalizePhone(phone);
  if (!normalized) return '';
  const digits = normalized.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length === 12) return digits.slice(2);
  return digits;
}

/**
 * Bir telefon numarasının olası tüm yazımlarını döndürür (DB araması için).
 * Eski/yeni kayıtlar farklı formatlarda olabilir.
 */
export function phoneVariants(phone?: string | null): string[] {
  if (!phone) return [];
  const bare = bareDigits(phone);
  if (!bare) return [];
  const normalized = normalizePhone(phone);
  const variants = new Set<string>([bare, phone]);
  if (normalized) variants.add(normalized);
  if (bare.length === 10) {
    variants.add('+90' + bare);
    variants.add('90' + bare);
    variants.add('0' + bare);
  }
  return [...variants];
}

/**
 * Yeni kayıt olan / telefonu güncellenen bir kullanıcı için
 * TÜM işletmelerdeki aynı telefonlu manuel müşterileri kullanıcıya linkler.
 * Sessiz çalışır — hata fırlatmaz.
 */
export async function linkManualCustomersForUser(
  userId: string,
  phone?: string | null,
): Promise<void> {
  if (!phone) return;
  try {
    const variants = phoneVariants(phone);
    if (variants.length === 0) return;
    await prisma.manualCustomer.updateMany({
      where: {
        linkedUserId: null,
        isActive: true,
        phone: { in: variants },
      },
      data: { linkedUserId: userId },
    });
  } catch (err) {
    // sessiz geç — kayıt akışını bloklamasın
    console.error('[phone] linkManualCustomersForUser error:', err);
  }
}

/**
 * Uygulama üzerinden randevu alan bir ÜYE'yi, ilgili işletmenin "Müşteriler"
 * listesine ekler/bağlar. Böylece hem panelde müşteri olarak görünür hem de
 * takvimden "Kayıtlı Müşteri" seçilebilir. Sessiz çalışır — randevu akışını bloklamaz.
 *
 * Sıra: (1) zaten bu işletmede linkli müşteri var mı? (2) aynı telefonlu linksiz
 * müşteri var mı → linkle. (3) yoksa yeni ManualCustomer oluştur (linkedUserId ile).
 */
export async function upsertManualCustomerForUser(
  businessId: string,
  user: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
    email?: string | null;
  },
): Promise<void> {
  try {
    const existing = await prisma.manualCustomer.findFirst({
      where: { businessId, linkedUserId: user.id },
      select: { id: true },
    });
    if (existing) return;

    const variants = phoneVariants(user.phone);
    if (variants.length > 0) {
      const byPhone = await prisma.manualCustomer.findFirst({
        where: { businessId, isActive: true, phone: { in: variants } },
        select: { id: true, linkedUserId: true },
      });
      if (byPhone) {
        if (!byPhone.linkedUserId) {
          await prisma.manualCustomer.update({
            where: { id: byPhone.id },
            data: { linkedUserId: user.id },
          });
        }
        return;
      }
    }

    await prisma.manualCustomer.create({
      data: {
        businessId,
        firstName: user.firstName?.trim() || 'Müşteri',
        lastName: user.lastName?.trim() || null,
        phone: normalizePhone(user.phone),
        email: user.email?.trim() || null,
        linkedUserId: user.id,
        notes: 'Uygulama üzerinden randevu aldı',
        isActive: true,
      },
    });
  } catch (err) {
    // Sessiz geç — randevu oluşturmayı bloklamasın
    console.error('[phone] upsertManualCustomerForUser error:', err);
  }
}

/**
 * Yeni eklenen bir manuel müşteri için: aynı telefonlu app user varsa
 * linkedUserId'yi set eder.
 */
export async function linkManualToExistingUser(
  manualCustomerId: string,
  phone?: string | null,
): Promise<void> {
  if (!phone) return;
  try {
    const variants = phoneVariants(phone);
    if (variants.length === 0) return;
    const appUser = await prisma.user.findFirst({
      where: { phone: { in: variants } },
      select: { id: true },
    });
    if (appUser) {
      await prisma.manualCustomer.update({
        where: { id: manualCustomerId },
        data: { linkedUserId: appUser.id },
      });
    }
  } catch (err) {
    console.error('[phone] linkManualToExistingUser error:', err);
  }
}
