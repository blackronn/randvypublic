import { prisma } from '@appointly/database';
import {
  CheckoutSaleType,
  AppointmentPackageUsageStatus,
  type CheckoutPaymentMethod,
  type CheckoutPaymentStatus,
  CustomerPackageStatus,
  PackageLedgerType,
  PackageStaffScope,
  Prisma,
} from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { resolvePaymentStatus } from '../businesses/sales-policy.js';
import { normalizePhone, phoneVariants } from '../../utils/phone.js';
import { getIstanbulDateRange, getLocalDateString } from '../../utils/time.js';
import { automaticPackageStatus, availableSessions, ledgerStep } from './package-policy.js';

const packageInclude = {
  items: { include: { service: { select: { id: true, name: true } } } },
  template: { select: { id: true, name: true } },
  soldByStaff: { select: { id: true, firstName: true, lastName: true } },
  checkout: { select: { id: true, paymentMethod: true, paymentStatus: true, total: true } },
  // Client UIs need a display name without a second round-trip — neither
  // relation is guaranteed (customerId/manualCustomerId are both nullable),
  // so callers should fall back to normalizedPhone.
  customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
  manualCustomer: { select: { id: true, firstName: true, lastName: true, phone: true } },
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
    const [templates, sales] = await Promise.all([
      prisma.packageTemplate.findMany({
        where: { businessId },
        include: { items: { include: { service: true } }, selectedStaff: { include: { staff: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.packageLedgerEntry.findMany({
        where: { type: PackageLedgerType.PACKAGE_SALE, customerPackage: { businessId } },
        distinct: ['customerPackageId'],
        select: {
          customerPackage: {
            select: {
              templateId: true,
              priceSnapshot: true,
              discount: true,
              checkout: { select: { paymentStatus: true } },
            },
          },
        },
      }),
    ]);
    const metrics = new Map<string, { salesCount: number; packageRevenue: number }>();
    for (const sale of sales) {
      const templateId = sale.customerPackage.templateId;
      if (!templateId) continue;
      const current = metrics.get(templateId) ?? { salesCount: 0, packageRevenue: 0 };
      current.salesCount += 1;
      if (sale.customerPackage.checkout?.paymentStatus === 'PAID') {
        current.packageRevenue += sale.customerPackage.priceSnapshot - sale.customerPackage.discount;
      }
      metrics.set(templateId, current);
    }
    return templates.map((template) => ({
      ...template,
      salesCount: metrics.get(template.id)?.salesCount ?? 0,
      packageRevenue: metrics.get(template.id)?.packageRevenue ?? 0,
    }));
  }

  async updateTemplate(businessId: string, id: string, input: Partial<{
    name: string; description: string | null; listPrice: number; salePrice: number;
    validityDays: number; isActive: boolean; isOnlinePurchasable: boolean;
    staffScope: PackageStaffScope; deductOnNoShow: boolean; isFreezable: boolean;
    isTransferable: boolean;
    items: Array<{ serviceId: string; sessionCount: number }>;
    selectedStaffIds: string[];
  }>) {
    return prisma.$transaction(async (tx) => {
      const found = await tx.packageTemplate.findFirst({ where: { id, businessId } });
      if (!found) throw new AppError('Paket şablonu bulunamadı', 404, ErrorCodes.NOT_FOUND);
      const items = input.items;
      const staffIds = input.selectedStaffIds === undefined
        ? undefined
        : [...new Set(input.selectedStaffIds)];
      if (items) {
        const serviceIds = [...new Set(items.map((item) => item.serviceId))];
        if (serviceIds.length !== items.length || serviceIds.length === 0) {
          throw new AppError('Paket hizmetleri boş veya tekrarlı olamaz', 422, ErrorCodes.VALIDATION_ERROR);
        }
        const count = await tx.service.count({ where: { businessId, id: { in: serviceIds } } });
        if (count !== serviceIds.length) throw new AppError('Hizmet bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
      if (staffIds) {
        const count = await tx.staff.count({ where: { businessId, id: { in: staffIds }, isActive: true } });
        if (count !== staffIds.length) throw new AppError('Personel bu işletmeye ait değil', 404, ErrorCodes.NOT_FOUND);
      }
      const nextScope = input.staffScope ?? found.staffScope;
      const nextStaffCount = staffIds?.length
        ?? await tx.packageTemplateStaff.count({ where: { templateId: id } });
      if (nextScope === PackageStaffScope.SELECTED && nextStaffCount === 0) {
        throw new AppError('Seçili personel kapsamı için personel seçilmelidir', 422, ErrorCodes.VALIDATION_ERROR);
      }
      const { items: _items, selectedStaffIds: _selectedStaffIds, ...scalar } = input;
      await tx.packageTemplate.update({ where: { id }, data: scalar });
      if (items) {
        await tx.packageTemplateItem.deleteMany({ where: { templateId: id } });
        await tx.packageTemplateItem.createMany({ data: items.map((item) => ({ ...item, templateId: id })) });
      }
      if (staffIds) {
        await tx.packageTemplateStaff.deleteMany({ where: { templateId: id } });
        if (staffIds.length > 0) {
          await tx.packageTemplateStaff.createMany({ data: staffIds.map((staffId) => ({ templateId: id, staffId })) });
        }
      }
      return tx.packageTemplate.findUniqueOrThrow({
        where: { id }, include: { items: { include: { service: true } }, selectedStaff: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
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
    paymentStatus?: CheckoutPaymentStatus;
    customerName?: string | null;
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
      if (!customer && !manualCustomer && normalizedPhone) {
        const customerName = input.customerName?.trim();
        if (!customerName) {
          throw new AppError('Yeni müşteri için customerName zorunludur', 422, ErrorCodes.VALIDATION_ERROR);
        }
        const [firstName, ...lastNameParts] = customerName.split(/\s+/);
        manualCustomer = await tx.manualCustomer.create({
          data: {
            businessId,
            firstName,
            lastName: lastNameParts.join(' ') || null,
            phone: normalizedPhone,
          },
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
        const checkout = await tx.checkout.findFirst({
          where: { id: checkoutId, businessId }, select: { id: true, paymentStatus: true },
        });
        if (!checkout) throw new AppError('Checkout bulunamadı', 404, ErrorCodes.NOT_FOUND);
        if (input.paymentStatus && input.paymentStatus !== checkout.paymentStatus) {
          await tx.checkout.update({ where: { id: checkout.id }, data: { paymentStatus: input.paymentStatus } });
        }
      } else {
        const paymentStatus = input.paymentStatus ?? 'PAID';
        const total = template.salePrice - discount;
        const checkout = await tx.checkout.create({
          data: {
            businessId,
            staffId: sellerId,
            customerId: customer?.id,
            manualCustomerId: manualCustomer?.id,
            subtotal: template.salePrice,
            discount,
            total,
            paymentMethod: input.paymentMethod,
            paymentStatus,
            // Paket satisi SERVICE degildir: prim tahakkuku (commissions.service)
            // saleType SERVICE olmayan adisyonu atlar. Alan bugune kadar hic
            // yazilmiyordu ve o bekci fiilen oluydu; artik gercek.
            saleType: CheckoutSaleType.PACKAGE,
            notes: input.notes,
            serviceName: template.name,
          },
        });
        checkoutId = checkout.id;

        // Kasa raporu geliri YALNIZCA checkout_payments'tan hesaplar
        // (bkz. cash-report.routes.ts). Tahsilat satiri yazilmadigi icin paket
        // satisi gunluk kasada hic gorunmuyor, borc takibinde de odenmis gibi
        // durup tahsilati bulunamiyordu.
        //
        // Yalnizca PAID'te yaziliyor: PENDING/PARTIALLY_PAID'te tahsil edilen
        // tutar girdide yok, uydurulmus bir rakam kasayi bozar. O durumda
        // adisyon borc olarak kalir ve tahsilat borc ekranindan girilir.
        if (paymentStatus === 'PAID' && total > 0) {
          await tx.checkoutPayment.create({
            data: {
              businessId,
              checkoutId,
              customerId: customer?.id,
              manualCustomerId: manualCustomer?.id,
              amount: total,
              method: input.paymentMethod,
              note: template.name,
              createdById: actor.userId,
            },
          });
        }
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
      include: {
        ...packageInclude,
        ledgerEntries: {
          orderBy: { createdAt: 'asc' },
          include: { actorStaff: { select: { firstName: true, lastName: true } } },
        },
        usages: true,
      },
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

  async releaseAppointmentServiceUsage(
    businessId: string,
    appointmentServiceId: string,
    actor: PackageActor,
  ) {
    return prisma.$transaction(async (tx) => {
      const appointmentService = await tx.appointmentService.findFirst({
        where: { id: appointmentServiceId, appointment: { businessId } },
        select: { appointmentId: true },
      });
      if (!appointmentService) throw new AppError('Randevu hizmeti bulunamadı', 404, ErrorCodes.NOT_FOUND);
      const usage = await tx.appointmentPackageUsage.findUnique({ where: { appointmentServiceId } });
      if (!usage || usage.status === AppointmentPackageUsageStatus.RELEASED) {
        return { released: false, usage: usage ?? null };
      }
      if (usage.status === AppointmentPackageUsageStatus.CONSUMED) {
        throw new AppError('Tüketilmiş kullanım doğrudan kaldırılamaz; manuel iade kullanın', 409, ErrorCodes.CONFLICT);
      }
      const item = await lockItem(tx, usage.customerPackageItemId);
      const previousBalance = availableSessions(item);
      await tx.customerPackageItem.update({
        where: { id: item.id }, data: { reservedSessions: { decrement: 1 } },
      });
      const released = await tx.appointmentPackageUsage.update({
        where: { id: usage.id }, data: { status: AppointmentPackageUsageStatus.RELEASED },
      });
      await appendLedger(tx, {
        customerPackageId: usage.customerPackageId,
        customerPackageItemId: item.id,
        type: PackageLedgerType.RESERVATION_RELEASED,
        appointmentId: appointmentService.appointmentId,
        appointmentServiceId,
        previousBalance,
        delta: 1,
        actor,
        reason: 'Kullanıcı seçimiyle paket kullanımı kaldırıldı',
      });
      await refreshStatus(tx, usage.customerPackageId);
      return { released: true, usage: released, previousBalance, nextBalance: previousBalance + 1 };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async bindAppointmentServiceUsage(
    businessId: string,
    appointmentServiceId: string,
    input: { customerPackageId: string; itemId: string },
    actor: PackageActor,
  ) {
    return prisma.$transaction(async (tx) => {
      const appointmentService = await tx.appointmentService.findFirst({
        where: { id: appointmentServiceId, appointment: { businessId } },
        include: {
          appointment: {
            include: {
              customer: { select: { phone: true } },
              manualCustomer: { select: { id: true, linkedUserId: true, phone: true } },
            },
          },
        },
      });
      if (!appointmentService) throw new AppError('Randevu hizmeti bulunamadı', 404, ErrorCodes.NOT_FOUND);
      const existing = await tx.appointmentPackageUsage.findUnique({ where: { appointmentServiceId } });
      if (existing?.status === AppointmentPackageUsageStatus.CONSUMED) {
        throw new AppError('Tüketilmiş kullanım değiştirilemez; manuel iade kullanın', 409, ErrorCodes.CONFLICT);
      }
      if (existing?.status === AppointmentPackageUsageStatus.RESERVED) {
        const oldItem = await lockItem(tx, existing.customerPackageItemId);
        const oldBalance = availableSessions(oldItem);
        await tx.customerPackageItem.update({
          where: { id: oldItem.id }, data: { reservedSessions: { decrement: 1 } },
        });
        await appendLedger(tx, {
          customerPackageId: existing.customerPackageId,
          customerPackageItemId: oldItem.id,
          type: PackageLedgerType.RESERVATION_RELEASED,
          appointmentId: appointmentService.appointmentId,
          appointmentServiceId,
          previousBalance: oldBalance,
          delta: 1,
          actor,
          reason: 'Paket kullanımı başka pakete taşındı',
        });
        await refreshStatus(tx, existing.customerPackageId);
      }

      const item = await tx.customerPackageItem.findFirst({
        where: {
          id: input.itemId,
          customerPackageId: input.customerPackageId,
          serviceId: appointmentService.serviceId,
          customerPackage: { businessId },
        },
        include: { customerPackage: { include: { manualCustomer: true } } },
      });
      if (!item) throw new AppError('Uygun paket kalemi bulunamadı', 404, ErrorCodes.NOT_FOUND);
      const sold = item.customerPackage;
      if (
        sold.status !== CustomerPackageStatus.ACTIVE
        || sold.startsAt > appointmentService.startTime
        || sold.endsAt <= appointmentService.startTime
      ) throw new AppError('Paket aktif veya tarih aralığında değil', 409, ErrorCodes.CONFLICT);
      if (
        sold.staffScopeSnapshot === PackageStaffScope.SELECTED
        && !sold.eligibleStaffIds.includes(appointmentService.staffId)
      ) throw new AppError('Paket bu personel için geçerli değil', 409, ErrorCodes.CONFLICT);

      const appointment = appointmentService.appointment;
      const phone = normalizePhone(appointment.customer?.phone ?? appointment.manualCustomer?.phone ?? null);
      const identityMatches = appointment.customerId
        ? sold.customerId === appointment.customerId
          || sold.manualCustomer?.linkedUserId === appointment.customerId
          || (!!phone && sold.normalizedPhone === phone)
        : appointment.manualCustomerId
          ? sold.manualCustomerId === appointment.manualCustomerId
            || (!!appointment.manualCustomer?.linkedUserId && sold.customerId === appointment.manualCustomer.linkedUserId)
            || (!!phone && sold.normalizedPhone === phone)
          : !!phone && sold.normalizedPhone === phone;
      if (!identityMatches) throw new AppError('Paket randevu müşterisine ait değil', 409, ErrorCodes.CONFLICT);

      const locked = await lockItem(tx, item.id);
      const previousBalance = availableSessions(locked);
      if (previousBalance < 1) throw new AppError('Pakette kullanılabilir seans yok', 409, ErrorCodes.CONFLICT);
      await tx.customerPackageItem.update({
        where: { id: locked.id }, data: { reservedSessions: { increment: 1 } },
      });
      const usage = existing
        ? await tx.appointmentPackageUsage.update({
            where: { id: existing.id },
            data: {
              customerPackageId: sold.id,
              customerPackageItemId: locked.id,
              status: AppointmentPackageUsageStatus.RESERVED,
            },
          })
        : await tx.appointmentPackageUsage.create({
            data: {
              appointmentServiceId,
              customerPackageId: sold.id,
              customerPackageItemId: locked.id,
            },
          });
      await appendLedger(tx, {
        customerPackageId: sold.id,
        customerPackageItemId: locked.id,
        type: PackageLedgerType.SESSION_RESERVED,
        appointmentId: appointment.id,
        appointmentServiceId,
        previousBalance,
        delta: -1,
        actor,
        reason: 'Kullanıcı seçimiyle paket kullanımı bağlandı',
      });
      await refreshStatus(tx, sold.id);
      return { usage, previousBalance, nextBalance: previousBalance - 1 };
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

  /**
   * Adisyon iptalinde randevunun TUKETILMIS paket seanslarini geri verir.
   *
   * Neden ayri bir yol: `settleAppointmentInTransaction` yalnizca RESERVED
   * satirlari topluyor (satir 739-742), `releaseAppointmentServiceUsage` ise
   * tuketilmis kullanimi geri almayi acikca reddediyor (satir 591-593). Adisyon
   * acilirken seans CONSUME ediliyor (checkout.routes.ts), iptalde ise hicbir sey
   * yapilmiyordu: 10 seanslik paketten dusen seans geri gelmiyordu.
   *
   * Seans RESERVED'a doner, RELEASED'a degil: randevu hala duruyor, yalnizca
   * adisyonu iptal edildi. Yeni adisyon kesilirse ayni seans tekrar tuketilir;
   * randevu iptal edilirse mevcut RELEASE yolu rezervasyonu birakir.
   */
  async revertAppointmentConsumptionInTransaction(
    tx: Prisma.TransactionClient,
    appointmentId: string,
    actor?: PackageActor,
  ) {
    const usages = await tx.appointmentPackageUsage.findMany({
      where: {
        appointmentService: { appointmentId },
        status: AppointmentPackageUsageStatus.CONSUMED,
      },
    });

    for (const usage of usages) {
      const item = await lockItem(tx, usage.customerPackageItemId);
      const balance = availableSessions(item);
      await tx.customerPackageItem.update({
        where: { id: item.id },
        data: { usedSessions: { decrement: 1 }, reservedSessions: { increment: 1 } },
      });
      await tx.appointmentPackageUsage.update({
        where: { id: usage.id },
        data: { status: AppointmentPackageUsageStatus.RESERVED },
      });
      await appendLedger(tx, {
        customerPackageId: item.customerPackageId,
        customerPackageItemId: item.id,
        type: PackageLedgerType.SESSION_RESERVED,
        appointmentId,
        appointmentServiceId: usage.appointmentServiceId,
        // Kullanilmistan rezerveye gecis kullanilabilir bakiyeyi degistirmez;
        // SESSION_CONSUMED de ayni sebeple delta 0 yaziyor.
        previousBalance: balance,
        delta: 0,
        actor,
        reason: 'Adisyon iptali — seans kullanımı geri alındı',
      });
      await refreshStatus(tx, item.customerPackageId);
    }

    return { revertedCount: usages.length };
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

  /**
   * SATIS ADISYONU IPTAL EDILEN paketleri kapatir (K1b).
   *
   * Adisyon iptali parayi kasadan dusurur; paket ACTIVE kalirsa musteri
   * parasi iade edilmis paketi kullanmaya devam ederdi. Aktif rezervasyonlar
   * serbest birakilir, paket REFUNDED olur (rezervasyon bekcisi ACTIVE
   * istedigi icin yeni kullanim otomatik engellenir). PARA BURADA YAZILMAZ:
   * tahsilat iptali adisyon iptal zincirinin isi.
   */
  async revertSoldViaCheckoutInTransaction(
    tx: Prisma.TransactionClient,
    checkoutId: string,
    actor: PackageActor,
  ): Promise<void> {
    const soldPackages = await tx.customerPackage.findMany({
      where: {
        checkoutId,
        status: {
          in: [
            CustomerPackageStatus.ACTIVE,
            CustomerPackageStatus.FROZEN,
            CustomerPackageStatus.EXPIRED,
          ],
        },
      },
      include: { items: true },
    });

    for (const sold of soldPackages) {
      let balance = sold.items.reduce((sum, item) => sum + availableSessions(item), 0);
      const reservations = await tx.appointmentPackageUsage.findMany({
        where: { customerPackageId: sold.id, status: AppointmentPackageUsageStatus.RESERVED },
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
          customerPackageId: sold.id,
          customerPackageItemId: item.id,
          type: PackageLedgerType.RESERVATION_RELEASED,
          appointmentId: usage.appointmentService.appointmentId,
          appointmentServiceId: usage.appointmentServiceId,
          previousBalance: itemBalance,
          delta: 1,
          actor,
          reason: 'Satış adisyonu iptali: aktif rezervasyon kaldırıldı',
        });
        balance += 1;
      }

      await tx.customerPackage.update({
        where: { id: sold.id },
        data: { status: CustomerPackageStatus.REFUNDED },
      });
      await appendLedger(tx, {
        customerPackageId: sold.id,
        type: PackageLedgerType.FULL_REFUND,
        previousBalance: balance,
        delta: 0,
        actor,
        reason: 'Satış adisyonu iptal edildi',
      });
    }
  }

  async lifecycleAction(businessId: string, customerPackageId: string, input: {
    action: 'FREEZE' | 'UNFREEZE' | 'EXTEND' | 'CANCEL' | 'FULL_REFUND' | 'PARTIAL_REFUND';
    reason: string;
    extensionDays?: number;
    /** Kismi iade tutari (kurus). PARTIAL_REFUND'da zorunlu. */
    amount?: number;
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
          // Ikinci iade ikinci negatif tahsilat yazardi; idempotent degil, reddet.
          if (current.status === CustomerPackageStatus.REFUNDED) {
            throw new AppError('Paket zaten iade edilmiş', 409, ErrorCodes.CONFLICT);
          }
          status = CustomerPackageStatus.REFUNDED;
          type = PackageLedgerType.FULL_REFUND;
          break;
        case 'PARTIAL_REFUND':
          if (!input.amount || input.amount < 1) {
            throw new AppError('Kısmi iade için tutar (kuruş) zorunludur', 422, ErrorCodes.VALIDATION_ERROR);
          }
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

      // PARA KOPRUSU — iade kasaya YANSIR.
      //
      // Onceden FULL/PARTIAL_REFUND yalnizca paket statusu + delta:0 ledger
      // yaziyordu; satis adisyonuna ve tahsilata dokunulmuyordu. Para kasada
      // "tahsil edilmis" kaliyor, kismi iadenin tutari da hicbir yapisal alana
      // gecmiyordu. Cozum: BUGUNE tarihli NEGATIF tahsilat satiri. Boylece
      // kasa raporunda iade iptal gunune duser (gecmis gunun kapanmis kasasi
      // degismez), adisyonun odeme durumu geriler ve tutarin yapisal izi
      // checkout_payments'ta kalir.
      let refundedAmount = 0;
      if (input.action === 'FULL_REFUND' || input.action === 'PARTIAL_REFUND') {
        if (!current.checkoutId) {
          if (input.action === 'PARTIAL_REFUND') {
            throw new AppError(
              'Bu paketin bağlı satış adisyonu yok; iade tutarı kaydedilemez',
              409,
              ErrorCodes.CONFLICT,
            );
          }
          // FULL_REFUND eski (adisyonsuz) kayitta yalnizca statuyu kapatir.
        } else {
          const saleCheckout = await tx.checkout.findUniqueOrThrow({
            where: { id: current.checkoutId },
            select: { id: true, total: true, isCancelled: true },
          });
          if (saleCheckout.isCancelled) {
            throw new AppError(
              'Satış adisyonu zaten iptal edilmiş; ayrıca iade kaydı gerekmiyor',
              409,
              ErrorCodes.CONFLICT,
            );
          }
          const activePayments = await tx.checkoutPayment.findMany({
            where: { checkoutId: saleCheckout.id, isCancelled: false },
            select: { amount: true },
          });
          const collected = activePayments.reduce((sum, p) => sum + p.amount, 0);
          refundedAmount = input.action === 'FULL_REFUND'
            ? Math.max(0, collected)
            : input.amount!;
          if (refundedAmount > Math.max(0, collected)) {
            const collectedTL = (Math.max(0, collected) / 100).toLocaleString('tr-TR', {
              minimumFractionDigits: 2, maximumFractionDigits: 2,
            });
            throw new AppError(
              `İade, tahsil edilen tutarı (${collectedTL} TL) aşamaz`,
              422,
              ErrorCodes.VALIDATION_ERROR,
            );
          }
          if (refundedAmount > 0) {
            await tx.checkoutPayment.create({
              data: {
                businessId,
                checkoutId: saleCheckout.id,
                customerId: current.customerId,
                manualCustomerId: current.manualCustomerId,
                amount: -refundedAmount,
                method: current.paymentMethod,
                note: `Paket iadesi: ${current.nameSnapshot}`.slice(0, 500),
                createdById: actor.userId,
              },
            });
            await tx.checkout.update({
              where: { id: saleCheckout.id },
              data: {
                paymentStatus: resolvePaymentStatus(saleCheckout.total, [
                  ...activePayments,
                  { amount: -refundedAmount },
                ]) as never,
              },
            });
          }
        }
      }

      await tx.customerPackage.update({ where: { id: current.id }, data: { status, endsAt } });
      await appendLedger(tx, {
        customerPackageId: current.id,
        type,
        previousBalance: balance,
        delta: 0,
        actor,
        reason: refundedAmount > 0
          ? `${input.reason} — iade: ${(refundedAmount / 100).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`
          : input.reason,
      });
      return tx.customerPackage.findUniqueOrThrow({ where: { id: current.id }, include: packageInclude });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}

export const packagesService = new PackagesService();
