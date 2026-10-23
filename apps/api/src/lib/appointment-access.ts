import { prisma } from '@appointly/database';
import type { Appointment } from '@prisma/client';
import { AppError, ErrorCodes } from '../utils/errors.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
  type StaffPermission,
  type ViewerScope,
} from './staff-permissions.js';

export async function getAppointmentOrThrow(appointmentId: string): Promise<
  Appointment & {
    business: { ownerId: string; name: string; cancellationMinHours: number };
    staff: { userId: string | null; firstName: string; lastName: string };
    customer: { id: string; firstName: string; lastName: string } | null;
  }
> {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      business: { select: { ownerId: true, name: true, cancellationMinHours: true } },
      staff: { select: { userId: true, firstName: true, lastName: true } },
      customer: { select: { id: true, firstName: true, lastName: true } },
    },
  });

  if (!appointment) {
    throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
  }

  return appointment;
}

/**
 * Isletme tarafinda olabilecek roller. Musteri bu listede yok; onun icin
 * kapsam sorgusu hic calistirilmaz.
 */
const BUSINESS_SIDE_ROLES = new Set(['ADMIN', 'BUSINESS_OWNER', 'STAFF']);

/**
 * Cagiranin bu isletmedeki kapsami; isletmeyle bagi yoksa null.
 *
 * HATA ATMAZ. Randevu uclarinin bir kismi ayni anda MUSTERI yolunu da tasiyor
 * (musteri kendi randevusunu gorur ve iptal eder). Orada 403 firlatmak o yolu
 * bozardi; cagiran once musteri mi diye bakar, sonra buna dusar.
 */
export async function resolveBusinessScopeOrNull(
  businessId: string,
  userId: string,
  role: string,
): Promise<ViewerScope | null> {
  if (!BUSINESS_SIDE_ROLES.has(role)) return null;
  try {
    return await resolveViewerScope(businessId, userId, role);
  } catch (error) {
    // Baska bir isletmenin personeli / sahibi: bu isletmede kapsami yok.
    if (error instanceof AppError && error.statusCode === 403) return null;
    throw error;
  }
}

/**
 * Randevu cagirana mi atanmis, baskasina mi?
 *
 * Kapsam ayrimi TEK YERDE secilir: cagri yerinde iki ayri kontrol yazilmaz,
 * dogru anahtar burada belirlenir ve `hasPermission` kapsamayi (genis yetki
 * dar yetkiyi kapsar) kendisi cozer.
 */
function scopedKey(
  scope: ViewerScope,
  appointmentStaffId: string,
  own: StaffPermission,
  all: StaffPermission,
): StaffPermission {
  return scope.staffId !== null && scope.staffId === appointmentStaffId ? own : all;
}

/** Randevuyu gorme anahtari: kendi randevusu mu, baskasininki mi. */
export function appointmentViewKey(
  scope: ViewerScope,
  appointmentStaffId: string,
): StaffPermission {
  return scopedKey(
    scope,
    appointmentStaffId,
    STAFF_PERMISSIONS.APPOINTMENTS_VIEW_OWN,
    STAFF_PERMISSIONS.APPOINTMENTS_VIEW_ALL,
  );
}

/** Randevu uzerinde islem anahtari: onayla, tamamla, gelmedi, iptal, ertele. */
export function appointmentManageKey(
  scope: ViewerScope,
  appointmentStaffId: string,
): StaffPermission {
  return scopedKey(
    scope,
    appointmentStaffId,
    STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_OWN,
    STAFF_PERMISSIONS.APPOINTMENTS_MANAGE_ALL,
  );
}

/**
 * Randevu detayini gorebilir mi?
 *
 * MUSTERI YOLU KORUNUR: randevunun sahibi musteri yetki listesine hic
 * bakilmadan gecer. Isletme tarafinda ise randevu kendisine atanmissa
 * `appointments.view.own`, baskasina atanmissa `appointments.view.all` gerekir.
 */
export async function assertCanViewAppointment(
  appointment: {
    businessId: string;
    staffId: string;
    customerId: string | null;
  },
  userId: string,
  role: string,
): Promise<void> {
  if (appointment.customerId === userId) return;

  const scope = await resolveBusinessScopeOrNull(appointment.businessId, userId, role);
  if (!scope) {
    throw new AppError('Bu randevuyu görüntüleme yetkiniz yok', 403, ErrorCodes.FORBIDDEN);
  }
  assertPermission(scope, appointmentViewKey(scope, appointment.staffId));
}

/**
 * Randevu uzerinde islem yetkisi (onayla, tamamla, gelmedi, ertele).
 *
 * Once uyelik, sonra yetki: `resolveViewerScope` bu isletmeyle bagi olmayani
 * zaten reddeder, ardindan kapsam anahtari sorulur. Cozulen kapsami dondurur
 * ki cagiran ayni istekte ikinci kez sorgu atmasin (aktarma, cakisma gibi ek
 * yetkiler ayni kapsam uzerinden sorulur).
 */
export async function assertCanManageAppointment(
  appointment: { businessId: string; staffId: string },
  userId: string,
  role: string,
): Promise<ViewerScope> {
  const scope = await resolveViewerScope(appointment.businessId, userId, role);
  assertPermission(scope, appointmentManageKey(scope, appointment.staffId));
  return scope;
}
