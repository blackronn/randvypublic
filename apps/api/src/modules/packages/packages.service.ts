import { prisma } from '@appointly/database';
import {
  AppointmentPackageUsageStatus,
  type CheckoutPaymentMethod,
  CustomerPackageStatus,
  PackageLedgerType,
  PackageStaffScope,
  Prisma,
} from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { normalizePhone, phoneVariants } from '../../utils/phone.js';
import { getIstanbulDateRange, getLocalDateString } from '../../utils/time.js';
import { automaticPackageStatus, availableSessions, ledgerStep } from './package-policy.js';

const packageInclude = {
  items: { include: { service: { select: { id: true, name: true } } } },
  template: { select: { id: true, name: true } },
  soldByStaff: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.CustomerPackageInclude;

export interface PackageActor {
  userId: string;
  staffId?: string | null;
}

function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function refreshStatus(tx: Prisma.TransactionClient, customerPackageId: string, now = new Date()) {
  const current = await tx.customerPackage.findUniqueOrThrow({
    where: { id: customerPackageId },
    include: { items: true },
  });
  const status = automaticPackageStatus({
    currentStatus: current.status,
    endsAt: current.endsAt,
    balances: current.items,
    now,
  });
  if (status !== current.status) {
    await tx.customerPackage.update({ where: { id: current.id }, data: { status } });
  }
  return status;
}

async function lockItem(tx: Prisma.TransactionClient, itemId: string) {
  await tx.$queryRaw`SELECT id FROM customer_package_items WHERE id = ${itemId}::uuid FOR UPDATE`;
  return tx.customerPackageItem.findUniqueOrThrow({ where: { id: itemId } });
}

async function appendLedger(
  tx: Prisma.TransactionClient,
  input: {
    customerPackageId: string;
    customerPackageItemId?: string | null;
    type: PackageLedgerType;
    appointmentId?: string;
    appointmentServiceId?: string;
    previousBalance: number;
    delta: number;
    actor?: PackageActor;
    reason?: string;
  },
) {
  const step = ledgerStep(input.previousBalance, input.delta);
  return tx.packageLedgerEntry.create({
    data: {
      customerPackageId: input.customerPackageId,
      customerPackageItemId: input.customerPackageItemId ?? null,
      type: input.type,
      appointmentId: input.appointmentId,
      appointmentServiceId: input.appointmentServiceId,
      ...step,
      actorUserId: input.actor?.userId,
      actorStaffId: input.actor?.staffId,
      reason: input.reason,
    },
  });
}

export class PackagesService {
  async createTemplate(businessId: string, input: {
    name: string;
    description?: string | null;
    listPrice: number;
    salePrice: number;
    validityDays: number;
    isActive?: boolean;
    isOnlinePurchasable?: boolean;
    staffScope: PackageStaffScope;
    deductOnNoShow?: boolean;
    isFreezable?: boolean;
    isTransferable?: boolean;
    items: Array<{ serviceId: string; sessionCount: number }>;
    selectedStaffIds?: string[];
  }) {
    const serviceIds = [...new Set(input.items.map((item) => item.serviceId))];
    const staffIds = [...new Set(input.selectedStaffIds ?? [])];
    if (serviceIds.length !== input.items.length || serviceIds.length === 0) {
      throw new AppError('Paket hizmetleri boş veya tekrarlı olamaz', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (input.staffScope === PackageStaffScope.SELECTED && staffIds.length === 0) {
      throw new AppError('Seçili personel kapsamı için personel seçilmelidir', 422, ErrorCodes.VALIDATION_ERROR);
    }
    const [services, staff] = await Promise.all([
      prisma.service.count({ where: { businessId, id: { in: serviceIds } } }),
      prisma.staff.count({ where: { businessId, id: { in: staffIds }, isActive: true } }),
    ]);
    if (services !== serviceIds.length || staff !== staffIds.length) {
      throw new AppError('Hizmet veya personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
    }
    return prisma.packageTemplate.create({
      data: {
        businessId,
        name: input.name,
        description: input.description,
        listPrice: input.listPrice,
        salePrice: input.salePrice,
        validityDays: input.validityDays,
        isActive: input.isActive ?? true,
        isOnlinePurchasable: input.isOnlinePurchasable ?? false,
        staffScope: input.staffScope,
        deductOnNoShow: input.deductOnNoShow ?? false,
        isFreezable: input.isFreezable ?? false,
        isTransferable: input.isTransferable ?? false,
        items: { create: input.items },
        selectedStaff: { create: staffIds.map((staffId) => ({ staffId })) },
      },
      include: { items: { include: { service: true } }, selectedStaff: true },
    });
  }

  async listTemplates(businessId: string) {
    return prisma.packageTemplate.findMany({
      where: { businessId },
      include: { items: { include: { service: true } }, selectedStaff: { include: { staff: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateTemplate(businessId: string, id: string, input: Partial<{
    name: string; description: string | null; listPrice: number; salePrice: number;
    validityDays: number; isActive: boolean; isOnlinePurchasable: boolean;
    staffScope: PackageStaffScope; deductOnNoShow: boolean; isFreezable: boolean;
    isTransferable: boolean;
  }>) {
    const found = await prisma.packageTemplate.findFirst({ where: { id, businessId }, select: { id: true } });
    if (!found) throw new AppError('Paket şablonu bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return prisma.packageTemplate.update({ where: { id }, data: input });
  }

  async deleteTemplate(businessId: string, id: string) {
    const deleted = await prisma.packageTemplate.deleteMany({ where: { id, businessId } });
    if (deleted.count !== 1) throw new AppError('Paket şablonu bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return { id };
  }

  async sell(businessId: string, input: {
    templateId: string;
    customerId?: string | null;
    manualCustomerId?: string | null;
    phone?: string | null;
    startsOn?: string;
    soldByStaffId?: string | null;
    checkoutId?: string | null;
    paymentMethod: CheckoutPaymentMethod;
    discount?: number;
    notes?: string | null;
  }, actor: PackageActor) {
    const normalizedPhone = input.phone ? normalizePhone(input.phone) : null;
    return prisma.$transaction(async (tx) => {
      const template = await tx.packageTemplate.findFirst({
        where: { id: input.templateId, businessId, isActive: true },
        include: { items: { include: { service: true } }, selectedStaff: true },
      });
      if (!template) throw new AppError('Aktif paket şablonu bulunamadı', 404, ErrorCodes.NOT_FOUND);

      let manualCustomer = input.manualCustomerId
        ? await tx.manualCustomer.findFirst({ where: { id: input.manualCustomerId, businessId } })
        : null;
      const customer = input.customerId
        ? await tx.user.findUnique({ where: { id: input.customerId }, select: { id: true, phone: true } })
        : null;
      if (input.customerId && !customer) throw new AppError('Müşteri bulunamadı', 404, ErrorCodes.NOT_FOUND);
      if (input.manualCustomerId && !manualCustomer) throw new AppError('Manuel müşteri bulunamadı', 404, ErrorCodes.NOT_FOUND);
      if (customer) {
        const [appointment, linkedManual] = await Promise.all([
          tx.appointment.findFirst({ where: { businessId, customerId: customer.id }, select: { id: true } }),
          tx.manualCustomer.findFirst({ where: { businessId, linkedUserId: customer.id }, select: { id: true } }),
        ]);
        if (!appointment && !linkedManual) {
          throw new AppError('Müşteri bu işletmeye ait değil', 403, ErrorCodes.FORBIDDEN);
        }
        manualCustomer = null;
      }
      if (!customer && !manualCustomer && !normalizedPhone) {
        throw new AppError('customerId, manualCustomerId veya telefon zorunludur', 422, ErrorCodes.VALIDATION_ERROR);
      }
      if (!customer && !manualCustomer && normalizedPhone) {
        manualCustomer = await tx.manualCustomer.findFirst({
          where: { businessId, phone: { in: phoneVariants(normalizedPhone) } },
        });
      }
      const sellerId = input.soldByStaffId ?? actor.staffId ?? null;
      if (sellerId) {
        const seller = await tx.staff.findFirst({ where: { id: sellerId, businessId, isActive: true }, select: { id: true } });
        if (!seller) throw new AppError('Satışı yapan personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
      const resolvedPhone = normalizePhone(customer?.phone ?? manualCustomer?.phone ?? normalizedPhone ?? '') || null;
      const startsOn = input.startsOn ?? getLocalDateString(new Date());
      const startsAt = getIstanbulDateRange(startsOn).start;
      const endsAt = getIstanbulDateRange(addCalendarDays(startsOn, template.validityDays - 1)).end;
      const discount = input.discount ?? 0;
      if (discount > template.salePrice) {
        throw new AppError('İndirim paket fiyatından yüksek olamaz', 422, ErrorCodes.VALIDATION_ERROR);
      }

      let checkoutId = input.checkoutId ?? null;
      if (checkoutId) {
        const checkout = await tx.checkout.findFirst({ where: { id: checkoutId, businessId }, select: { id: true } });
        if (!checkout) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);
      } else {
        const checkout = await tx.checkout.create({
          data: {
            businessId,
            staffId: sellerId,
            customerId: customer?.id,
            manualCustomerId: manualCustomer?.id,
            subtotal: template.salePrice,
            discount,
            total: template.salePrice - discount,
            paymentMethod: input.paymentMethod,
            notes: input.notes,
            serviceName: template.name,
          },
        });
        checkoutId = checkout.id;
      }

      const sold = await tx.customerPackage.create({
        data: {
          businessId,
          templateId: template.id,
          customerId: customer?.id,
          manualCustomerId: manualCustomer?.id,
          normalizedPhone: resolvedPhone,
          nameSnapshot: template.name,
          priceSnapshot: template.salePrice,
          staffScopeSnapshot: template.staffScope,
          eligibleStaffIds: template.selectedStaff.map((entry) => entry.staffId),
          deductOnNoShow: template.deductOnNoShow,
          isFreezable: template.isFreezable,
          startsAt,
          endsAt,
          soldByStaffId: sellerId,
          checkoutId,
          paymentMethod: input.paymentMethod,
          discount,
          notes: input.notes,
          items: {
            create: template.items.map((item) => ({
              serviceId: item.serviceId,
              serviceName: item.service.name,
              totalSessions: item.sessionCount,
            })),
          },
        },
        include: { items: true },
      });
      for (const item of sold.items) {
        await appendLedger(tx, {
          customerPackageId: sold.id,
          customerPackageItemId: item.id,
          type: PackageLedgerType.PACKAGE_SALE,
          previousBalance: 0,
          delta: item.totalSessions,
          actor,
          reason: 'Paket satışı',
        });
      }
      return tx.customerPackage.findUniqueOrThrow({ where: { id: sold.id }, include: packageInclude });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listCustomerPackages(businessId: string, query: {
    customerId?: string; manualCustomerId?: string; phone?: string; status?: CustomerPackageStatus;
  }) {
    const now = new Date();
    await prisma.customerPackage.updateMany({
      where: { businessId, status: CustomerPackageStatus.ACTIVE, endsAt: { lte: now } },
      data: { status: CustomerPackageStatus.EXPIRED },
    });
    const identity = query.customerId
      ? { customerId: query.customerId }
      : query.manualCustomerId
        ? { manualCustomerId: query.manualCustomerId }
        : query.phone
          ? { normalizedPhone: normalizePhone(query.phone) }
          : {};
    return prisma.customerPackage.findMany({
      where: { businessId, ...identity, ...(query.status ? { status: query.status } : {}) },
      include: packageInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getById(businessId: string, id: string) {
    const value = await prisma.customerPackage.findFirst({
      where: { id, businessId },
      include: { ...packageInclude, ledgerEntries: { orderBy: { createdAt: 'asc' } }, usages: true },
    });
    if (!value) throw new AppError('Müşteri paketi bulunamadı', 404, ErrorCodes.NOT_FOUND);
    return value;
  }

  async reserveForAppointment(appointmentId: string, actor?: PackageActor) {
    return prisma.$transaction(
      (tx) => this.reserveForAppointmentInTransaction(tx, appointmentId, actor),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async reserveForAppointmentInTransaction(
    tx: Prisma.TransactionClient,
    appointmentId: string,
    actor?: PackageActor,
  ) {
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: { manualCustomer: true, customer: { select: { phone: true } }, services: true },
      });
      if (!appointment) throw new AppError('Randevu bulunamadı', 404, ErrorCodes.NOT_FOUND);
      await tx.customerPackage.updateMany({
        where: {
          businessId: appointment.businessId,
          status: CustomerPackageStatus.ACTIVE,
          endsAt: { lte: new Date() },
        },
        data: { status: CustomerPackageStatus.EXPIRED },
      });
      const phone = normalizePhone(appointment.customer?.phone ?? appointment.manualCustomer?.phone ?? '') || null;
      const identities: Prisma.CustomerPackageWhereInput[] = [];
      if (appointment.customerId) {
        identities.push({ customerId: appointment.customerId });
        identities.push({ manualCustomer: { linkedUserId: appointment.customerId } });
      } else if (appointment.manualCustomerId) {
        if (appointment.manualCustomer?.linkedUserId) {
          identities.push({ customerId: appointment.manualCustomer.linkedUserId });
        }
        identities.push({ manualCustomerId: appointment.manualCustomerId });
      }
      if (phone) identities.push({ normalizedPhone: phone });
      if (identities.length === 0) return [];

      const results = [];
      for (const appointmentService of appointment.services) {
        const existing = await tx.appointmentPackageUsage.findUnique({
          where: { appointmentServiceId: appointmentService.id },
        });
        if (existing && existing.status !== AppointmentPackageUsageStatus.RELEASED) continue;
        let candidates: Array<{ id: string }> = [];
        for (const identity of identities) {
          candidates = await tx.customerPackageItem.findMany({
            where: {
              serviceId: appointmentService.serviceId,
              customerPackage: {
                businessId: appointment.businessId,
                ...identity,
                status: CustomerPackageStatus.ACTIVE,
                startsAt: { lte: appointmentService.startTime },
                endsAt: { gt: appointmentService.startTime },
                OR: [
                  { staffScopeSnapshot: PackageStaffScope.ALL },
                  { eligibleStaffIds: { has: appointmentService.staffId } },
                ],
              },
            },
            select: { id: true },
            orderBy: { customerPackage: { endsAt: 'asc' } },
          });
          if (candidates.length > 0) break;
        }
        for (const candidate of candidates) {
          const item = await lockItem(tx, candidate.id);
          const balance = availableSessions(item);
          if (balance <= 0) continue;
          await tx.customerPackageItem.update({
            where: { id: item.id }, data: { reservedSessions: { increment: 1 } },
          });
          const usage = existing
            ? await tx.appointmentPackageUsage.update({
                where: { id: existing.id },
                data: {
                  customerPackageId: item.customerPackageId,
                  customerPackageItemId: item.id,
                  status: AppointmentPackageUsageStatus.RESERVED,
                },
              })
            : await tx.appointmentPackageUsage.create({
                data: {
                  appointmentServiceId: appointmentService.id,
                  customerPackageId: item.customerPackageId,
                  customerPackageItemId: item.id,
                },
              });
          await appendLedger(tx, {
            customerPackageId: item.customerPackageId,
            customerPackageItemId: item.id,
            type: PackageLedgerType.SESSION_RESERVED,
            appointmentId,
            appointmentServiceId: appointmentService.id,
            previousBalance: balance,
            delta: -1,
            actor,
            reason: 'Randevu için seans rezervasyonu',
          });
          await refreshStatus(tx, item.customerPackageId);
          results.push(usage);
          break;
        }
      }
      return results;
  }

  async settleAppointment(appointmentId: string, mode: 'CONSUME' | 'RELEASE' | 'NO_SHOW', actor?: PackageActor) {
    return prisma.$transaction(
      (tx) => this.settleAppointmentInTransaction(tx, appointmentId, mode, actor),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async rebindAppointment(appointmentId: string, actor?: PackageActor) {
    return prisma.$transaction(async (tx) => {
      await this.settleAppointmentInTransaction(tx, appointmentId, 'RELEASE', actor);
      return this.reserveForAppointmentInTransaction(tx, appointmentId, actor);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async settleAppointmentInTransaction(
    tx: Prisma.TransactionClient,
    appointmentId: string,
    mode: 'CONSUME' | 'RELEASE' | 'NO_SHOW',
    actor?: PackageActor,
  ) {
      const usages = await tx.appointmentPackageUsage.findMany({
        where: { appointmentService: { appointmentId }, status: AppointmentPackageUsageStatus.RESERVED },
        include: { customerPackage: true },
      });
      for (const usage of usages) {
        const shouldConsume = mode === 'CONSUME'
          || (mode === 'NO_SHOW' && usage.customerPackage.deductOnNoShow);
        const item = await lockItem(tx, usage.customerPackageItemId);
        const balance = availableSessions(item);
        if (shouldConsume) {
          await tx.customerPackageItem.update({
            where: { id: item.id },
            data: { reservedSessions: { decrement: 1 }, usedSessions: { increment: 1 } },
          });
          await tx.appointmentPackageUsage.update({
            where: { id: usage.id }, data: { status: AppointmentPackageUsageStatus.CONSUMED },
          });
          await appendLedger(tx, {
            customerPackageId: item.customerPackageId,
            customerPackageItemId: item.id,
            type: PackageLedgerType.SESSION_CONSUMED,
            appointmentId,
            appointmentServiceId: usage.appointmentServiceId,
            previousBalance: balance,
            delta: 0,
            actor,
            reason: mode === 'NO_SHOW' ? 'No-show seans düşümü' : 'Randevu tamamlandı',
          });
        } else {
          await tx.customerPackageItem.update({
            where: { id: item.id }, data: { reservedSessions: { decrement: 1 } },
          });
          await tx.appointmentPackageUsage.update({
            where: { id: usage.id }, data: { status: AppointmentPackageUsageStatus.RELEASED },
          });
          await appendLedger(tx, {
            customerPackageId: item.customerPackageId,
            customerPackageItemId: item.id,
            type: PackageLedgerType.RESERVATION_RELEASED,
            appointmentId,
            appointmentServiceId: usage.appointmentServiceId,
            previousBalance: balance,
            delta: 1,
            actor,
            reason: mode === 'NO_SHOW' ? 'No-show rezervasyonu iade edildi' : 'Randevu iptali',
          });
        }
        await refreshStatus(tx, item.customerPackageId);
      }
      return { affectedCount: usages.length };
  }

  async manualAdjust(businessId: string, customerPackageId: string, input: {
    itemId: string; direction: 'DEBIT' | 'CREDIT'; reason: string;
  }, actor: PackageActor) {
    return prisma.$transaction(async (tx) => {
      const owned = await tx.customerPackage.findFirst({ where: { id: customerPackageId, businessId } });
      if (!owned) throw new AppError('Müşteri paketi bulunamadı', 404, ErrorCodes.NOT_FOUND);
      const item = await lockItem(tx, input.itemId);
      if (item.customerPackageId !== owned.id) {
        throw new AppError('Paket kalemi bulunamadı', 404, ErrorCodes.NOT_FOUND);
      }
      const balance = availableSessions(item);
      const delta = input.direction === 'DEBIT' ? -1 : 1;
      if (delta < 0 && balance < 1) throw new AppError('Kullanılabilir seans yok', 409, ErrorCodes.CONFLICT);
      if (delta > 0 && item.usedSessions < 1) throw new AppError('İade edilecek kullanılmış seans yok', 409, ErrorCodes.CONFLICT);
      await tx.customerPackageItem.update({
        where: { id: item.id },
        data: input.direction === 'DEBIT'
          ? { usedSessions: { increment: 1 } }
          : { usedSessions: { decrement: 1 } },
      });
      await appendLedger(tx, {
        customerPackageId,
        customerPackageItemId: item.id,
        type: input.direction === 'DEBIT' ? PackageLedgerType.MANUAL_DEBIT : PackageLedgerType.MANUAL_CREDIT,
        previousBalance: balance,
        delta,
        actor,
        reason: input.reason,
      });
      await refreshStatus(tx, customerPackageId);
      return tx.customerPackage.findUniqueOrThrow({ where: { id: customerPackageId }, include: packageInclude });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async lifecycleAction(businessId: string, customerPackageId: string, input: {
    action: 'FREEZE' | 'UNFREEZE' | 'EXTEND' | 'CANCEL' | 'FULL_REFUND' | 'PARTIAL_REFUND';
    reason: string;
    extensionDays?: number;
  }, actor: PackageActor) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM customer_packages WHERE id = ${customerPackageId}::uuid FOR UPDATE`;
      const current = await tx.customerPackage.findFirst({
        where: { id: customerPackageId, businessId }, include: { items: true },
      });
      if (!current) throw new AppError('Müşteri paketi bulunamadı', 404, ErrorCodes.NOT_FOUND);
      let balance = current.items.reduce((sum, item) => sum + availableSessions(item), 0);
      let status = current.status;
      let endsAt = current.endsAt;
      let type: PackageLedgerType;

      switch (input.action) {
        case 'FREEZE':
          if (!current.isFreezable || current.status !== CustomerPackageStatus.ACTIVE) {
            throw new AppError('Bu paket dondurulamaz', 409, ErrorCodes.CONFLICT);
          }
          status = CustomerPackageStatus.FROZEN;
          type = PackageLedgerType.FROZEN;
          break;
        case 'UNFREEZE':
          if (current.status !== CustomerPackageStatus.FROZEN) {
            throw new AppError('Paket dondurulmuş değil', 409, ErrorCodes.CONFLICT);
          }
          status = automaticPackageStatus({
            currentStatus: CustomerPackageStatus.ACTIVE,
            endsAt: current.endsAt,
            balances: current.items,
          });
          type = PackageLedgerType.UNFROZEN;
          break;
        case 'EXTEND': {
          if (!input.extensionDays || input.extensionDays < 1) {
            throw new AppError('extensionDays pozitif olmalıdır', 422, ErrorCodes.VALIDATION_ERROR);
          }
          if (
            current.status === CustomerPackageStatus.CANCELLED
            || current.status === CustomerPackageStatus.REFUNDED
          ) {
            throw new AppError('İptal veya iade edilmiş paket uzatılamaz', 409, ErrorCodes.CONFLICT);
          }
          const endDate = getLocalDateString(current.endsAt);
          endsAt = getIstanbulDateRange(addCalendarDays(endDate, input.extensionDays)).end;
          status = current.status === CustomerPackageStatus.EXPIRED
            ? automaticPackageStatus({
                currentStatus: CustomerPackageStatus.ACTIVE, endsAt, balances: current.items,
              })
            : current.status;
          type = PackageLedgerType.EXTENDED;
          break;
        }
        case 'CANCEL':
          status = CustomerPackageStatus.CANCELLED;
          type = PackageLedgerType.CANCELLED;
          break;
        case 'FULL_REFUND':
          status = CustomerPackageStatus.REFUNDED;
          type = PackageLedgerType.FULL_REFUND;
          break;
        case 'PARTIAL_REFUND':
          type = PackageLedgerType.PARTIAL_REFUND;
          break;
      }

      if (input.action === 'CANCEL' || input.action === 'FULL_REFUND') {
        const reservations = await tx.appointmentPackageUsage.findMany({
          where: { customerPackageId: current.id, status: AppointmentPackageUsageStatus.RESERVED },
          include: { appointmentService: { select: { appointmentId: true } } },
        });
        for (const usage of reservations) {
          const item = await lockItem(tx, usage.customerPackageItemId);
          const itemBalance = availableSessions(item);
          await tx.customerPackageItem.update({
            where: { id: item.id }, data: { reservedSessions: { decrement: 1 } },
          });
          await tx.appointmentPackageUsage.update({
            where: { id: usage.id }, data: { status: AppointmentPackageUsageStatus.RELEASED },
          });
          await appendLedger(tx, {
            customerPackageId: current.id,
            customerPackageItemId: item.id,
            type: PackageLedgerType.RESERVATION_RELEASED,
            appointmentId: usage.appointmentService.appointmentId,
            appointmentServiceId: usage.appointmentServiceId,
            previousBalance: itemBalance,
            delta: 1,
            actor,
            reason: `${input.action}: aktif rezervasyon kaldırıldı`,
          });
          balance += 1;
        }
      }

      await tx.customerPackage.update({ where: { id: current.id }, data: { status, endsAt } });
      await appendLedger(tx, {
        customerPackageId: current.id,
        type,
        previousBalance: balance,
        delta: 0,
        actor,
        reason: input.reason,
      });
      return tx.customerPackage.findUniqueOrThrow({ where: { id: current.id }, include: packageInclude });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}

export const packagesService = new PackagesService();
