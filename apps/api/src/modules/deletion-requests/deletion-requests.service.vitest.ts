import { describe, expect, it, vi } from 'vitest';
import { DELETION_NOTIFICATION_ACTIONS, DeletionRequestsService } from './deletion-requests.service.js';
import { AppError } from '../../utils/errors.js';

/**
 * Isletme silme admin onayli TALEP akisidir. Bu testler su sozlesmeyi sabitler:
 *  1. Yalnizca sahip talep acar; personel 403.
 *  2. Bekleyen talep varken ikinci talep 409.
 *  3. Sahip bekleyen talebi iptal edebilir (CANCELLED).
 *  4. Admin onayi isletmeyi VE sahip hesabini anonimlestirir, talep APPROVED olur.
 *  5. Admin reddi anonimlestirme YAPMAZ, sahibe gerekceli bildirim gider.
 *  6. Sonuclandirma atomik sahiplenmeyle yapilir (updateMany where PENDING);
 *     yarisi kaybeden 409 alir, anonimlestirme iki kez kosmaz.
 *  7. Anonimlestirme yarida duserse talep PENDING'e geri alinir.
 *  8. Zaten silinmis (anonim) isletme icin yeni talep 409.
 */

const OWNER = 'owner-1';
const STAFF = 'staff-1';
const ADMIN = 'admin-1';
const BIZ = { id: 'biz-1', name: 'Kuafor Ayse', ownerId: OWNER, isActive: true };

function pendingRequest(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'req-1',
    businessId: BIZ.id,
    requestedByUserId: OWNER,
    reason: null,
    status: 'PENDING',
    adminNote: null,
    resolvedByAdminId: null,
    resolvedAt: null,
    createdAt: new Date('2026-08-20T10:00:00Z'),
    updatedAt: new Date('2026-08-20T10:00:00Z'),
    ...overrides,
  };
}

function makeDeps(opts: {
  pending?: ReturnType<typeof pendingRequest> | null;
  business?: typeof BIZ;
  // updateMany'nin dondurdugu count; 0 = yarisi baska istek kazandi.
  claimCount?: number;
} = {}) {
  const pending = opts.pending ?? null;
  const business = opts.business ?? BIZ;
  const deps = {
    db: {
      business: { findUnique: vi.fn(async () => business) },
      businessDeletionRequest: {
        findFirst: vi.fn(async () => pending),
        findUnique: vi.fn(async () => pending),
        findMany: vi.fn(async () => []),
        count: vi.fn(async () => 0),
        create: vi.fn(async (args: unknown) => ({
          ...pendingRequest(),
          ...(args as { data: Record<string, unknown> }).data,
        })),
        update: vi.fn(async (args: unknown) => ({
          ...(pending ?? pendingRequest()),
          ...(args as { data: Record<string, unknown> }).data,
        })),
        updateMany: vi.fn(async (_args: unknown) => ({ count: opts.claimCount ?? 1 })),
      },
      adminAuditLog: { create: vi.fn(async (_args: unknown) => ({})) },
    },
    notify: vi.fn(),
    recordAudit: vi.fn(async () => true),
    anonymizeBusiness: vi.fn(async () => undefined),
    anonymizeOwner: vi.fn(async () => undefined),
  };
  return deps;
}

async function expectStatus(promise: Promise<unknown>, status: number) {
  await expect(promise).rejects.toSatisfy((err: unknown) =>
    err instanceof AppError && err.statusCode === status,
  );
}

describe('deletion request — create', () => {
  it('owner creates a PENDING request, gets a "received" notification and an audit row', async () => {
    const deps = makeDeps();
    const service = new DeletionRequestsService(deps as never);

    const result = await service.create(BIZ.id, OWNER, '  Kapatiyorum  ');

    expect(deps.db.businessDeletionRequest.create).toHaveBeenCalledTimes(1);
    const createArgs = deps.db.businessDeletionRequest.create.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(createArgs.data).toMatchObject({ businessId: BIZ.id, requestedByUserId: OWNER, reason: 'Kapatiyorum' });
    expect(result.status).toBe('PENDING');

    // Isletme verisine DOKUNULMAZ: talep sadece kuyruga girer.
    expect(deps.anonymizeBusiness).not.toHaveBeenCalled();

    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify.mock.calls[0]![0]).toMatchObject({
      userId: OWNER,
      type: 'SYSTEM',
      data: { action: DELETION_NOTIFICATION_ACTIONS.RECEIVED },
    });

    expect(deps.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'deletion.requested', actor: { userId: OWNER, role: 'OWNER' } }),
    );
  });

  it('staff member is rejected with 403 even though they belong to the business', async () => {
    const deps = makeDeps();
    const service = new DeletionRequestsService(deps as never);

    await expectStatus(service.create(BIZ.id, STAFF), 403);
    expect(deps.db.businessDeletionRequest.create).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it('second request while one is PENDING is rejected with 409', async () => {
    const deps = makeDeps({ pending: pendingRequest() });
    const service = new DeletionRequestsService(deps as never);

    await expectStatus(service.create(BIZ.id, OWNER), 409);
    expect(deps.db.businessDeletionRequest.create).not.toHaveBeenCalled();
  });

  it('already anonymised business (APPROVED earlier) cannot open a new request (409)', async () => {
    const deps = makeDeps({ business: { ...BIZ, name: 'Silinmiş İşletme', isActive: false } });
    const service = new DeletionRequestsService(deps as never);

    await expectStatus(service.create(BIZ.id, OWNER), 409);
    expect(deps.db.businessDeletionRequest.create).not.toHaveBeenCalled();
  });

  it('concurrent POST losing the partial unique index (P2002) surfaces as 409', async () => {
    const deps = makeDeps();
    deps.db.businessDeletionRequest.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }));
    const service = new DeletionRequestsService(deps as never);

    await expectStatus(service.create(BIZ.id, OWNER), 409);
    expect(deps.notify).not.toHaveBeenCalled();
  });
});

describe('deletion request — cancel', () => {
  it('owner cancels the pending request (CANCELLED)', async () => {
    const deps = makeDeps({ pending: pendingRequest() });
    const service = new DeletionRequestsService(deps as never);

    const result = await service.cancel(BIZ.id, OWNER);

    expect(result.status).toBe('CANCELLED');
    const updateArgs = deps.db.businessDeletionRequest.update.mock.calls[0]![0] as {
      where: { id: string };
      data: Record<string, unknown>;
    };
    expect(updateArgs.where.id).toBe('req-1');
    expect(updateArgs.data.status).toBe('CANCELLED');
    expect(deps.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'deletion.cancelled' }));
  });

  it('cancel without a pending request is 404; staff cannot cancel', async () => {
    await expectStatus(new DeletionRequestsService(makeDeps() as never).cancel(BIZ.id, OWNER), 404);
    await expectStatus(
      new DeletionRequestsService(makeDeps({ pending: pendingRequest() }) as never).cancel(BIZ.id, STAFF),
      403,
    );
  });
});

describe('deletion request — admin resolve', () => {
  it('approve claims the request atomically, anonymises business AND owner, marks APPROVED and writes admin audit', async () => {
    const deps = makeDeps({ pending: pendingRequest() });
    const service = new DeletionRequestsService(deps as never);

    const result = await service.resolve('req-1', ADMIN, 'approve', 'Onaylandi');

    // Sahiplenme: yalnizca hala PENDING olan satir guncellenir.
    const claim = deps.db.businessDeletionRequest.updateMany.mock.calls[0]![0] as {
      where: Record<string, unknown>; data: Record<string, unknown>;
    };
    expect(claim.where).toMatchObject({ id: 'req-1', status: 'PENDING' });
    expect(claim.data).toMatchObject({ status: 'APPROVED', adminNote: 'Onaylandi', resolvedByAdminId: ADMIN });

    expect(deps.anonymizeBusiness).toHaveBeenCalledWith(BIZ.id);
    // Sahip hesabi da anonimlesir: aksi halde ownedBusiness satiri kaldigindan
    // sahip kendi hesabini hicbir yoldan silemezdi (deleteOwnAccount 422).
    expect(deps.anonymizeOwner).toHaveBeenCalledWith(OWNER);
    // Bildirim anonimlestirmeden ONCE gider (sonra gidecek hesap kalmaz).
    expect(deps.notify.mock.invocationCallOrder[0]!).toBeLessThan(deps.anonymizeOwner.mock.invocationCallOrder[0]!);
    expect(result.status).toBe('APPROVED');
    expect(result.adminNote).toBe('Onaylandi');

    const audit = deps.db.adminAuditLog.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(audit.data).toMatchObject({
      actorAdminId: ADMIN,
      targetType: 'BUSINESS',
      targetId: BIZ.id,
      action: 'business.deletion.approved',
      businessId: BIZ.id,
    });

    // Sahip hesabi silinmedigi icin bildirim ona gider; ad anonimlesmeden
    // ONCE okundugu icin gercek isletme adi mesajda yer alir.
    expect(deps.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER,
        data: expect.objectContaining({ action: DELETION_NOTIFICATION_ACTIONS.APPROVED }),
      }),
    );
  });

  it('reject does NOT anonymise, marks REJECTED and notifies the owner with the note', async () => {
    const deps = makeDeps({ pending: pendingRequest() });
    const service = new DeletionRequestsService(deps as never);

    const result = await service.resolve('req-1', ADMIN, 'reject', 'Acik borc var');

    expect(deps.anonymizeBusiness).not.toHaveBeenCalled();
    expect(result.status).toBe('REJECTED');

    expect(deps.notify).toHaveBeenCalledTimes(1);
    const notice = deps.notify.mock.calls[0]![0] as { userId: string; body: string; data: { action: string } };
    expect(notice.userId).toBe(OWNER);
    expect(notice.data.action).toBe(DELETION_NOTIFICATION_ACTIONS.REJECTED);
    expect(notice.body).toContain('Acik borc var');

    const audit = deps.db.adminAuditLog.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(audit.data.action).toBe('business.deletion.rejected');
  });

  it('already resolved request cannot be resolved again (409)', async () => {
    const deps = makeDeps({ pending: pendingRequest({ status: 'REJECTED' }) });
    const service = new DeletionRequestsService(deps as never);

    await expectStatus(service.resolve('req-1', ADMIN, 'approve'), 409);
    expect(deps.anonymizeBusiness).not.toHaveBeenCalled();
  });

  it('losing the claim race (row no longer PENDING at update time) is 409 and does NOT anonymise or notify', async () => {
    // findUnique hala PENDING gorur ama updateMany 0 satir gunceller: baska
    // bir admin/cift tiklama bizden once sonuclandirdi.
    const deps = makeDeps({ pending: pendingRequest(), claimCount: 0 });
    const service = new DeletionRequestsService(deps as never);

    await expectStatus(service.resolve('req-1', ADMIN, 'approve'), 409);
    expect(deps.anonymizeBusiness).not.toHaveBeenCalled();
    expect(deps.anonymizeOwner).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
    expect(deps.db.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it('anonymisation failure puts the request back to PENDING and rethrows', async () => {
    const deps = makeDeps({ pending: pendingRequest() });
    deps.anonymizeOwner.mockRejectedValueOnce(new Error('[kullanici bilgileri] P2028'));
    const service = new DeletionRequestsService(deps as never);

    await expect(service.resolve('req-1', ADMIN, 'approve')).rejects.toThrow('P2028');

    const revert = deps.db.businessDeletionRequest.update.mock.calls[0]![0] as {
      where: { id: string }; data: Record<string, unknown>;
    };
    expect(revert.where.id).toBe('req-1');
    expect(revert.data).toMatchObject({ status: 'PENDING', resolvedByAdminId: null, resolvedAt: null });
    expect(deps.db.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it('approve on an already-anonymised business skips business anonymisation but still closes the owner account', async () => {
    const deps = makeDeps({
      pending: pendingRequest(),
      business: { ...BIZ, name: 'Silinmiş İşletme', isActive: false },
    });
    const service = new DeletionRequestsService(deps as never);

    await service.resolve('req-1', ADMIN, 'approve');
    expect(deps.anonymizeBusiness).not.toHaveBeenCalled();
    expect(deps.anonymizeOwner).toHaveBeenCalledWith(OWNER);
  });
});
