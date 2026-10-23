import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { verifyAppointmentCancelToken } from '../../utils/appointment-cancel-token.js';
import { appointmentsService } from './appointments.service.js';

/**
 * MISAFIR IPTAL BAGLANTISI — is kurallari ve uc mantigi
 *
 * Onay mesajindaki "Randevuyu iptal et" baglantisi buraya gelir. Oturum yok;
 * kimlik = imzali token. Kurallar uygulama ici musteri iptaliyle birebir:
 * yalnizca PENDING/CONFIRMED ve baslangica en az 2 saat varken.
 *
 * Guvenlik: gecersiz/suresi dolmus/baska amacli token ile "randevu yok"
 * AYNI generic 404'u verir; saldirgan token tahmin ederek randevu varligini
 * ogrenemez. Sayfada gosterilen veri asgari (soyad/telefon/e-posta YOK).
 */

export const CANCEL_LINK_MIN_HOURS = 2;
export const CANCEL_LINK_NOT_FOUND_MESSAGE = 'Bağlantı geçersiz veya süresi dolmuş';

export type CancelLinkReason = 'ok' | 'too_late' | 'past' | 'already_cancelled' | 'not_cancellable';

export interface CancelLinkAppointmentSummary {
  businessName: string;
  businessPhone: string | null;
  /** Iptal sonrasi "Yeni randevu al" isletme profiline gider. */
  businessSlug: string;
  serviceNames: string[];
  staffName: string;
  startTime: string; // ISO
  customerFirstName: string;
}

export interface CancelLinkState {
  canCancel: boolean;
  reason: CancelLinkReason;
  appointment: CancelLinkAppointmentSummary;
  minutesUntilStart: number;
  minHours?: number;
  /**
   * Yalnizca POST yanitinda: iptali BU istek mi yapti? Idempotent "zaten
   * iptal" yanitinda false; web bu sayede "iptal ettiniz" yerine "zaten
   * iptal edilmis" gosterir (ornegin isletme bu arada iptal ettiyse).
   */
  cancelledByThisRequest?: boolean;
}

/** Saf kural: durum + zamandan iptal edilebilirlik. Test edilebilir, DB'siz. */
export function evaluateCancelLink(
  input: { status: AppointmentStatus; startTime: Date; business?: { cancellationMinHours?: number } },
  now: Date = new Date(),
): { canCancel: boolean; reason: CancelLinkReason; minutesUntilStart: number; minHours: number } {
  const minHours = input.business?.cancellationMinHours ?? CANCEL_LINK_MIN_HOURS;
  const minutesUntilStart = Math.floor((input.startTime.getTime() - now.getTime()) / 60_000);
  const reason = ((): CancelLinkReason => {
    if (
      input.status === AppointmentStatus.CANCELLED_BY_CUSTOMER
      || input.status === AppointmentStatus.CANCELLED_BY_BUSINESS
    ) return 'already_cancelled';
    if (input.status !== AppointmentStatus.PENDING && input.status !== AppointmentStatus.CONFIRMED) {
      return 'not_cancellable';
    }
    if (minutesUntilStart < 0) return 'past';
    if (minutesUntilStart < minHours * 60) return 'too_late';
    return 'ok';
  })();
  return { canCancel: reason === 'ok', reason, minutesUntilStart, minHours };
}

/** Sayfaya donen asgari randevu kaydi (DB'den secilen alanlar). */
export interface CancelLinkAppointmentRecord {
  id: string;
  status: AppointmentStatus;
  startTime: Date;
  business: { name: string; phone: string | null; slug: string; cancellationMinHours?: number };
  staff: { firstName: string; lastName: string };
  service: { name: string } | null;
  services: Array<{ service: { name: string } | null }>;
  customer: { firstName: string } | null;
  manualCustomer: { firstName: string } | null;
  walkInName: string | null;
}

export interface GuestCancelDeps {
  findAppointment: (appointmentId: string) => Promise<CancelLinkAppointmentRecord | null>;
  cancelAppointment: (appointmentId: string, reason: string, customerLabel: string) => Promise<unknown>;
  now?: () => Date;
}

async function findAppointmentForCancelLink(appointmentId: string): Promise<CancelLinkAppointmentRecord | null> {
  return prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      status: true,
      startTime: true,
      business: { select: { name: true, phone: true, slug: true, cancellationMinHours: true } },
      staff: { select: { firstName: true, lastName: true } },
      service: { select: { name: true } },
      services: { orderBy: { sortOrder: 'asc' }, select: { service: { select: { name: true } } } },
      customer: { select: { firstName: true } },
      manualCustomer: { select: { firstName: true } },
      walkInName: true,
    },
  });
}

function summarize(record: CancelLinkAppointmentRecord): CancelLinkAppointmentSummary {
  const multi = record.services
    .map((item) => item.service?.name)
    .filter((name): name is string => !!name);
  const serviceNames = multi.length ? multi : (record.service?.name ? [record.service.name] : []);
  return {
    businessName: record.business.name,
    businessPhone: record.business.phone,
    businessSlug: record.business.slug,
    serviceNames,
    staffName: `${record.staff.firstName} ${record.staff.lastName}`.trim(),
    startTime: record.startTime.toISOString(),
    customerFirstName: record.customer?.firstName
      ?? record.manualCustomer?.firstName
      ?? record.walkInName?.split(' ')[0]
      ?? 'Müşteri',
  };
}

export const DEFAULT_CANCEL_LINK_REASON = 'Müşteri bağlantıdan iptal etti';

export class GuestCancelService {
  constructor(private readonly deps: GuestCancelDeps) {}

  /** Token → kayit; gecersiz token veya kayit yok → generic 404. */
  private async resolve(token: string): Promise<CancelLinkAppointmentRecord> {
    const verified = verifyAppointmentCancelToken(token);
    const record = verified ? await this.deps.findAppointment(verified.appointmentId) : null;
    if (!record) {
      throw new AppError(CANCEL_LINK_NOT_FOUND_MESSAGE, 404, ErrorCodes.NOT_FOUND);
    }
    return record;
  }

  async getState(token: string): Promise<CancelLinkState> {
    const record = await this.resolve(token);
    const verdict = evaluateCancelLink(record, this.deps.now?.() ?? new Date());
    return { ...verdict, appointment: summarize(record) };
  }

  /**
   * Iptal. Zaten iptalse 200 + already_cancelled (idempotent: kullanici
   * baglantiya iki kez basabilir, ikinci basis hata gormemeli). Diger
   * iptal-edilemez durumlar 409 + sebep; sayfa buna gore mesaj verir.
   */
  async cancel(token: string, rawReason: string | undefined): Promise<CancelLinkState> {
    const record = await this.resolve(token);
    const now = this.deps.now?.() ?? new Date();
    const verdict = evaluateCancelLink(record, now);
    const summary = summarize(record);

    if (verdict.reason === 'already_cancelled') {
      return { ...verdict, appointment: summary, cancelledByThisRequest: false };
    }
    if (!verdict.canCancel) {
      throw new AppError(
        verdict.reason === 'too_late'
          ? `Randevuya ${verdict.minHours} saatten az kaldığı için iptal edilemez`
          : 'Bu randevu iptal edilemez',
        409,
        ErrorCodes.CONFLICT,
        { reason: verdict.reason },
      );
    }

    const reason = rawReason?.trim() || DEFAULT_CANCEL_LINK_REASON;
    await this.deps.cancelAppointment(record.id, reason, summary.customerFirstName);

    return {
      canCancel: false,
      reason: 'already_cancelled',
      minutesUntilStart: verdict.minutesUntilStart,
      minHours: verdict.minHours,
      appointment: summary,
      cancelledByThisRequest: true,
    };
  }
}

export const guestCancelService = new GuestCancelService({
  findAppointment: findAppointmentForCancelLink,
  cancelAppointment: (id, reason, label) => appointmentsService.cancelByCancelLink(id, reason, label),
});
