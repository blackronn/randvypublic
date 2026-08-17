import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminService } from './admin.service.js';

const mockPrisma = vi.hoisted(() => {
  const tx = {
    user: {
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    business: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    appointmentPackageUsage: {
      deleteMany: vi.fn(),
    },
    packageLedgerEntry: {
      deleteMany: vi.fn(),
    },
    customerPackageItem: {
      deleteMany: vi.fn(),
    },
    customerPackage: {
      deleteMany: vi.fn(),
    },
    packageTemplateItem: {
      deleteMany: vi.fn(),
    },
    packageTemplate: {
      deleteMany: vi.fn(),
    },
    appointment: {
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    review: {
      deleteMany: vi.fn(),
    },
    abuseReport: {
      deleteMany: vi.fn(),
    },
    adminNote: {
      deleteMany: vi.fn(),
    },
    businessAddress: {
      deleteMany: vi.fn(),
    },
    businessHour: {
      deleteMany: vi.fn(),
    },
    businessImage: {
      deleteMany: vi.fn(),
    },
    businessPortfolioImage: {
      deleteMany: vi.fn(),
    },
    businessSocialLink: {
      deleteMany: vi.fn(),
    },
    campaign: {
      deleteMany: vi.fn(),
    },
    campaignService: {
      deleteMany: vi.fn(),
    },
    checkout: {
      deleteMany: vi.fn(),
    },
    checkoutItem: {
      deleteMany: vi.fn(),
    },
    checkoutPayment: {
      deleteMany: vi.fn(),
    },
    customerFavorite: {
      deleteMany: vi.fn(),
    },
    expense: {
      deleteMany: vi.fn(),
    },
    expenseCategory: {
      deleteMany: vi.fn(),
    },
    googleCalendarConnection: {
      deleteMany: vi.fn(),
    },
    googleCalendarEvent: {
      deleteMany: vi.fn(),
    },
    googleCalendarOAuthState: {
      deleteMany: vi.fn(),
    },
    manualCustomer: {
      deleteMany: vi.fn(),
    },
    packageTemplateStaff: {
      deleteMany: vi.fn(),
    },
    paymentAttempt: {
      deleteMany: vi.fn(),
    },
    service: {
      deleteMany: vi.fn(),
    },
    serviceCategory: {
      deleteMany: vi.fn(),
    },
    staffService: {
      deleteMany: vi.fn(),
    },
    staffWorkHour: {
      deleteMany: vi.fn(),
    },
    timeOff: {
      deleteMany: vi.fn(),
    },
    subscription: {
      deleteMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    payment: {
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    adminAuditLog: {
      create: vi.fn(),
    },
    staff: {
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
  };

  return {
    tx,
    transactionCommitted: false,
    prisma: {
      // Silme artik uzun transaction yerine dogrudan prisma uzerinden
      // adim adim calisiyor; ayni model sahteleri burada da gerekli.
      ...tx,
      businessCategory: {
        findUnique: vi.fn(),
      },
      // `...tx` uzerine yaziyoruz; silme adimlarinin ihtiyaci olan
      // delete/deleteMany sahteleri korunsun diye birlestiriliyor.
      user: {
        ...tx.user,
        findUnique: vi.fn(),
      },
      business: {
        ...tx.business,
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
        const result = await callback(tx);
        mockPrisma.transactionCommitted = true;
        return result;
      }),
    },
  };
});

const mockHash = vi.hoisted(() => ({
  hashPassword: vi.fn(async (password: string) => `hashed:${password}`),
}));

const mockSlug = vi.hoisted(() => ({
  generateUniqueSlug: vi.fn(async () => 'test-business'),
}));

const mockSms = vi.hoisted(() => ({
  businessOwnerCredentialsSMS: vi.fn((password: string) => `sms:${password}`),
  sendSMSOrThrow: vi.fn(async () => undefined),
}));

const mockCrypto = vi.hoisted(() => ({
  randomBytes: vi.fn(() => ({
    toString: vi.fn(() => 'temporary-password'),
  })),
}));

vi.mock('@appointly/database', () => ({ prisma: mockPrisma.prisma }));
vi.mock('@prisma/client', () => ({
  AppointmentStatus: {},
  Prisma: {},
  AdminAuditTargetType: { SUBSCRIPTION: 'SUBSCRIPTION' },
  PaymentMethod: { CASH: 'CASH', ONLINE: 'ONLINE', OTHER: 'OTHER' },
  PaymentStatus: { SUCCESS: 'SUCCESS' },
  SubscriptionStatus: {
    TRIALING: 'TRIALING',
    ACTIVE: 'ACTIVE',
    EXPIRED: 'EXPIRED',
    CANCELLED: 'CANCELLED',
  },
  SubscriptionSource: {
    APPLE: 'APPLE',
    ADMIN_GRANT: 'ADMIN_GRANT',
  },
  UserRole: {
    BUSINESS_OWNER: 'BUSINESS_OWNER',
    CUSTOMER: 'CUSTOMER',
    ADMIN: 'ADMIN',
  },
}));
vi.mock('../../utils/hash.js', () => mockHash);
vi.mock('../../utils/slug.js', () => mockSlug);
vi.mock('../../utils/sms.service.js', () => mockSms);
vi.mock('crypto', () => mockCrypto);
vi.mock('../auth/auth.service.js', () => ({
  authService: {
    forgotPassword: vi.fn(),
  },
}));

const createBusinessInput = {
  ownerFirstName: 'Ayse',
  ownerLastName: 'Yilmaz',
  ownerEmail: 'owner@example.com',
  ownerPhone: '+905551112233',
  name: 'Test Business',
  description: 'Description',
  categoryId: 'category-1',
  phone: '+902121112233',
  email: 'business@example.com',
  website: 'https://example.com',
  address: {
    street: 'Test Street',
    city: 'Istanbul',
    district: 'Kadikoy',
    latitude: 41,
    longitude: 29,
    postalCode: '34000',
  },
};

function setupSuccessfulBusinessCreate() {
  mockPrisma.prisma.businessCategory.findUnique.mockResolvedValue({
    id: 'category-1',
    isActive: true,
  });
  mockPrisma.tx.business.findUnique.mockResolvedValue(null);
  mockPrisma.tx.user.create.mockResolvedValue({
    id: 'owner-1',
    email: createBusinessInput.ownerEmail,
    firstName: createBusinessInput.ownerFirstName,
    lastName: createBusinessInput.ownerLastName,
    phone: createBusinessInput.ownerPhone,
    role: 'BUSINESS_OWNER',
  });
  mockPrisma.tx.business.create.mockResolvedValue({
    id: 'business-1',
    ownerId: 'owner-1',
    slug: 'test-business',
    owner: {
      id: 'owner-1',
      firstName: createBusinessInput.ownerFirstName,
      lastName: createBusinessInput.ownerLastName,
      email: createBusinessInput.ownerEmail,
    },
  });
}

describe('AdminService.createBusiness owner credentials', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.transactionCommitted = false;
    setupSuccessfulBusinessCreate();
  });

  it('creates a new owner with a forced password change and sends one credential SMS', async () => {
    mockPrisma.prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    const result = await new AdminService().createBusiness(createBusinessInput);

    expect(mockPrisma.tx.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: createBusinessInput.ownerEmail,
        phone: createBusinessInput.ownerPhone,
        role: 'BUSINESS_OWNER',
        passwordHash: 'hashed:temporary-password',
        isVerified: true,
        isActive: true,
        mustChangePassword: true,
      }),
    });
    expect(mockSms.businessOwnerCredentialsSMS).toHaveBeenCalledWith('temporary-password');
    expect(mockSms.sendSMSOrThrow).toHaveBeenCalledWith(
      createBusinessInput.ownerPhone,
      'sms:temporary-password',
    );
    expect(mockSms.sendSMSOrThrow).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain('temporary-password');
    expect(mockPrisma.transactionCommitted).toBe(true);
  });

  it('adds the admin-created owner as active staff for the new business', async () => {
    mockPrisma.prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    await new AdminService().createBusiness(createBusinessInput);

    expect(mockPrisma.tx.staff.create).toHaveBeenCalledWith({
      data: {
        businessId: 'business-1',
        userId: 'owner-1',
        firstName: createBusinessInput.ownerFirstName,
        lastName: createBusinessInput.ownerLastName,
        isActive: true,
        color: '#6C47FF',
      },
    });
  });

  it('rejects a new owner without a phone before creating records', async () => {
    mockPrisma.prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      new AdminService().createBusiness({ ...createBusinessInput, ownerPhone: undefined }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(mockPrisma.prisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.tx.user.create).not.toHaveBeenCalled();
    expect(mockSms.sendSMSOrThrow).not.toHaveBeenCalled();
  });

  it('rejects a duplicate phone before creating records or sending SMS', async () => {
    mockPrisma.prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'other-user', email: 'other@example.com' });

    await expect(new AdminService().createBusiness(createBusinessInput)).rejects.toMatchObject({
      statusCode: 409,
    });

    expect(mockPrisma.prisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.tx.user.create).not.toHaveBeenCalled();
    expect(mockSms.sendSMSOrThrow).not.toHaveBeenCalled();
  });

  it('does not commit owner or business creation when credential SMS fails', async () => {
    mockPrisma.prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    mockSms.sendSMSOrThrow.mockRejectedValueOnce(new Error('sms provider down'));

    await expect(new AdminService().createBusiness(createBusinessInput)).rejects.toThrow(
      'sms provider down',
    );

    expect(mockPrisma.tx.user.create).toHaveBeenCalled();
    expect(mockPrisma.tx.business.create).not.toHaveBeenCalled();
    expect(mockPrisma.transactionCommitted).toBe(false);
  });

  it('upgrades an existing owner and creates the business without sending credentials', async () => {
    mockPrisma.prisma.user.findUnique.mockResolvedValueOnce({
      id: 'owner-1',
      email: createBusinessInput.ownerEmail,
      firstName: createBusinessInput.ownerFirstName,
      lastName: createBusinessInput.ownerLastName,
      role: 'CUSTOMER',
    });
    mockPrisma.tx.business.findFirst.mockResolvedValue(null);
    mockPrisma.tx.user.update.mockResolvedValue({
      id: 'owner-1',
      role: 'BUSINESS_OWNER',
    });

    await new AdminService().createBusiness(createBusinessInput);

    expect(mockPrisma.tx.user.create).not.toHaveBeenCalled();
    expect(mockHash.hashPassword).not.toHaveBeenCalled();
    expect(mockSms.sendSMSOrThrow).not.toHaveBeenCalled();
    expect(mockPrisma.tx.user.update).toHaveBeenCalledWith({
      where: { id: 'owner-1' },
      data: { role: 'BUSINESS_OWNER' },
    });
    expect(mockPrisma.tx.business.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownerId: 'owner-1' }),
      }),
    );
  });
});

describe('AdminService destructive cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.transactionCommitted = false;
  });

  it('deletes package dependencies before deleting a business', async () => {
    mockPrisma.prisma.business.findUnique.mockResolvedValue({ id: 'business-1' });

    await new AdminService().deleteBusiness('business-1');

    expect(mockPrisma.tx.appointmentPackageUsage.deleteMany).toHaveBeenCalledWith({
      where: { customerPackage: { businessId: 'business-1' } },
    });
    expect(mockPrisma.tx.packageLedgerEntry.deleteMany).toHaveBeenCalledWith({
      where: { customerPackage: { businessId: 'business-1' } },
    });
    expect(mockPrisma.tx.customerPackageItem.deleteMany).toHaveBeenCalledWith({
      where: { customerPackage: { businessId: 'business-1' } },
    });
    expect(mockPrisma.tx.customerPackage.deleteMany).toHaveBeenCalledWith({
      where: { businessId: 'business-1' },
    });
    expect(mockPrisma.tx.appointment.deleteMany).toHaveBeenCalledWith({
      where: { businessId: 'business-1' },
    });
    expect(mockPrisma.tx.business.delete).toHaveBeenCalledWith({ where: { id: 'business-1' } });

    const packageDeleteOrder = mockPrisma.tx.customerPackage.deleteMany.mock.invocationCallOrder[0];
    const appointmentDeleteOrder = mockPrisma.tx.appointment.deleteMany.mock.invocationCallOrder[0];
    const businessDeleteOrder = mockPrisma.tx.business.delete.mock.invocationCallOrder[0];
    expect(packageDeleteOrder).toBeLessThan(appointmentDeleteOrder);
    expect(appointmentDeleteOrder).toBeLessThan(businessDeleteOrder);
    // Silme artik tek bir uzun transaction icinde yapilmiyor: cok kayitli
    // isletmede islem suresi dolmus sayilip PrismaClientUnknownRequestError
    // firlatiyordu. Onemli olan adimlarin DOGRU SIRADA calismasi (yukarida
    // dogrulandi), tek bir transaction'a sigmasi degil.
    expect(mockPrisma.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('uses the same package-safe cleanup when deleting a business owner', async () => {
    mockPrisma.prisma.user.findUnique.mockResolvedValue({
      id: 'owner-1',
      role: 'BUSINESS_OWNER',
      ownedBusiness: { id: 'business-1' },
    });

    await new AdminService().deleteUser('owner-1');

    expect(mockPrisma.tx.customerPackage.deleteMany).toHaveBeenCalledWith({
      where: { businessId: 'business-1' },
    });
    expect(mockPrisma.tx.business.delete).toHaveBeenCalledWith({ where: { id: 'business-1' } });
    expect(mockPrisma.tx.user.delete).toHaveBeenCalledWith({ where: { id: 'owner-1' } });
    expect(mockPrisma.tx.business.delete.mock.invocationCallOrder[0])
      .toBeLessThan(mockPrisma.tx.user.delete.mock.invocationCallOrder[0]);
  });
});

describe('AdminService manual subscription management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.transactionCommitted = false;
  });

  it('creates a paid manual subscription, payment, activation and audit in one transaction', async () => {
    mockPrisma.tx.business.findUnique.mockResolvedValue({
      id: 'business-1',
      name: 'Test Business',
      subscription: null,
    });
    mockPrisma.tx.subscription.create.mockResolvedValue({ id: 'subscription-1' });
    mockPrisma.tx.payment.create.mockResolvedValue({ id: 'payment-1' });
    mockPrisma.tx.business.update.mockResolvedValue({ id: 'business-1', isActive: true });
    mockPrisma.tx.adminAuditLog.create.mockResolvedValue({ id: 'audit-1' });

    await new AdminService().grantManualSubscription(
      'business-1',
      { months: 3, amount: 1000, paymentMethod: 'CASH' as never, isFree: false, note: 'Elden tahsil edildi' },
      'admin-1',
    );

    expect(mockPrisma.tx.subscription.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'business-1',
        plan: 'QUARTERLY',
        status: 'ACTIVE',
        price: 1000,
        isRecurring: false,
      }),
    });
    expect(mockPrisma.tx.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        subscriptionId: 'subscription-1',
        amount: 1000,
        method: 'CASH',
        status: 'SUCCESS',
      }),
    });
    expect(mockPrisma.tx.business.update).toHaveBeenCalledWith({
      where: { id: 'business-1' },
      data: { isActive: true },
    });
    expect(mockPrisma.tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'subscription.manual.granted' }),
    });
    expect(mockPrisma.transactionCommitted).toBe(true);
  });

  it('does not create a payment for a free grant', async () => {
    mockPrisma.tx.business.findUnique.mockResolvedValue({
      id: 'business-1', name: 'Test Business', subscription: null,
    });
    mockPrisma.tx.subscription.create.mockResolvedValue({ id: 'subscription-1' });
    mockPrisma.tx.business.update.mockResolvedValue({ id: 'business-1' });
    mockPrisma.tx.adminAuditLog.create.mockResolvedValue({ id: 'audit-1' });

    await new AdminService().grantManualSubscription(
      'business-1',
      { months: 1, amount: 500, paymentMethod: 'OTHER' as never, isFree: true, note: 'Hediye abonelik' },
      'admin-1',
    );

    expect(mockPrisma.tx.payment.create).not.toHaveBeenCalled();
    expect(mockPrisma.tx.subscription.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ price: 0 }),
    });
  });

  it('immediately terminates access and records the previous end date', async () => {
    const previousEndDate = new Date('2026-12-01T00:00:00.000Z');
    mockPrisma.tx.subscription.findUnique.mockResolvedValue({
      id: 'subscription-1', businessId: 'business-1', endDate: previousEndDate,
      business: { name: 'Test Business' },
    });
    mockPrisma.tx.subscription.update.mockResolvedValue({ id: 'subscription-1', status: 'EXPIRED' });
    mockPrisma.tx.business.update.mockResolvedValue({ id: 'business-1', isActive: false });
    mockPrisma.tx.adminAuditLog.create.mockResolvedValue({ id: 'audit-1' });

    await new AdminService().terminateManagedSubscription('business-1', 'Sözleşme sona erdi', 'admin-1');

    expect(mockPrisma.tx.subscription.update).toHaveBeenCalledWith({
      where: { businessId: 'business-1' },
      data: expect.objectContaining({ status: 'EXPIRED', isRecurring: false }),
    });
    expect(mockPrisma.tx.business.update).toHaveBeenCalledWith({
      where: { id: 'business-1' }, data: { isActive: false },
    });
    expect(mockPrisma.tx.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'subscription.terminated.by-admin',
        metadata: expect.objectContaining({ previousEndDate }),
      }),
    });
  });
});

describe('AdminService.getBusiness legacy fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a basic business detail when extended admin relations are unavailable', async () => {
    mockPrisma.prisma.business.findUnique
      .mockRejectedValueOnce(new Error('relation "support_tickets" does not exist'))
      .mockResolvedValueOnce({
        id: 'business-1',
        name: 'Legacy Business',
        isApproved: true,
        isVerified: true,
        address: { city: 'Istanbul' },
        hours: [{ id: 'hour-1' }],
        services: [{ id: 'service-1', name: 'Kesim', price: 500, durationMinutes: 30 }],
        staff: [{ id: 'staff-1', firstName: 'Ali', lastName: 'Veli' }],
        subscription: null,
        owner: { id: 'owner-1', firstName: 'Owner', lastName: 'User', email: 'owner@example.com', phone: null },
        category: { id: 'category-1', name: 'Kuafor' },
        appointments: [],
        reviews: [],
      });

    const result = await new AdminService().getBusiness('business-1');

    expect(mockPrisma.prisma.business.findUnique).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      id: 'business-1',
      name: 'Legacy Business',
      supportTickets: [],
      adminNotes: [],
      auditLogs: [],
      messageLogs: [],
      abuseReports: [],
      setup: { completed: 6, total: 7 },
    });
    expect(result.services[0].price).toBe(500);
  });
});
