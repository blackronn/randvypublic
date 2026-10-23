import type { Request, Response } from 'express';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { prisma } from '@appointly/database';
import { businessesService } from './businesses.service.js';
import { buildReportCsv, reportFileName } from './report-export.js';
import { buildReportWorkbook } from './report-export-xlsx.js';
import { getBusinessSetupStatus } from './setup-status.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';

export class BusinessesController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const result = await businessesService.list({
      category: req.query.category as string | undefined,
      city: req.query.city as string | undefined,
      district: req.query.district as string | undefined,
      search: req.query.search as string | undefined,
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
      radius: req.query.radius !== undefined ? Number(req.query.radius) : undefined,
      page: req.query.page !== undefined ? Number(req.query.page) : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      date: req.query.date as string | undefined,
      time: req.query.time as string | undefined,
    });

    sendSuccess(res, result);
  });

  getBySlug = asyncHandler(async (req: Request, res: Response) => {
    const business = await businessesService.getBySlug(req.params.slug);
    sendSuccess(res, business);
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const business = await businessesService.create(req.user!.userId, req.body);
    sendSuccess(res, business, 201, 'İşletme oluşturuldu');
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const business = await businessesService.update(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, business, 200, 'İşletme güncellendi');
  });

  updateAddress = asyncHandler(async (req: Request, res: Response) => {
    const address = await businessesService.updateAddress(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.body,
    );
    sendSuccess(res, address, 200, 'Adres güncellendi');
  });

  updateHours = asyncHandler(async (req: Request, res: Response) => {
    const hours = await businessesService.updateHours(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.body.hours,
      req.body.slotIntervalMinutes !== undefined ? Number(req.body.slotIntervalMinutes) : undefined,
    );
    sendSuccess(res, hours, 200, 'Çalışma saatleri güncellendi');
  });

  getAvailability = asyncHandler(async (req: Request, res: Response) => {
    const slots = await businessesService.getAvailability(
      req.params.id,
      req.query.staffId as string,
      req.query.serviceId as string,
      req.query.date as string,
      Array.isArray(req.query.serviceIds) ? req.query.serviceIds.map(String) : undefined,
    );
    sendSuccess(res, slots);
  });

  getHours = asyncHandler(async (req: Request, res: Response) => {
    const hours = await businessesService.getHours(
      req.params.id,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, hours);
  });

  getStats = asyncHandler(async (req: Request, res: Response) => {
    const mine = req.query.mine === 'true' || req.query.mine === '1';
    const stats = await businessesService.getDashboardStats(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      { mine },
    );
    sendSuccess(res, stats);
  });

  /**
   * Menudeki "Isletmeni tamamla" kartinin verisi.
   *
   * Kurulum durumu ayar ekranlarinin (hizmet, personel, saat, fotograf) bir
   * ozeti; o yuzden gorme anahtari settings.view — karti gorup adimlara
   * dokunan kisi ilgili ekrani da acabiliyor olmali.
   */
  getSetupStatus = asyncHandler(async (req: Request, res: Response) => {
    const businessId = req.params.id;
    const business = await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.SETTINGS_VIEW);

    sendSuccess(res, await getBusinessSetupStatus(business));
  });

  getCustomers = asyncHandler(async (req: Request, res: Response) => {
    const customers = await businessesService.getCustomers(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.query.search as string | undefined,
    );
    sendSuccess(res, customers);
  });

  getReports = asyncHandler(async (req: Request, res: Response) => {
    const report = await businessesService.getReports(
      req.params.id,
      req.user!.userId,
      req.user!.role,
      req.query.from as string | undefined,
      req.query.to as string | undefined,
    );
    sendSuccess(res, report);
  });

  /** Gelir raporunu CSV (varsayilan) ya da ?format=xlsx ile Excel olarak indirir. */
  exportReports = asyncHandler(async (req: Request, res: Response) => {
    const businessId = req.params.id;
    // Disa aktarim ayri bir yetki: raporu ekranda gorebilen herkes onu dosya
    // olarak disariya cikarabilmemeli. getReports zaten REPORTS_VIEW_OWN
    // ariyor ve kapsami daraltiyor; burada yalnizca indirme hakki sorulur.
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.REPORTS_EXPORT);

    const report = await businessesService.getReports(
      businessId,
      req.user!.userId,
      req.user!.role,
      req.query.from as string | undefined,
      req.query.to as string | undefined,
    );

    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { name: true },
    });

    const base = {
      businessName: business?.name ?? 'İşletme',
      from: report.from,
      to: report.to,
      summary: report.summary,
      dailyRevenue: report.dailyRevenue,
      byService: report.byService,
      bySection: report.bySection,
      byStaff: report.byStaff,
    };

    // ?format=xlsx: renkli personel sayfali gercek Excel. Varsayilan CSV kalir;
    // eski istemciler (ve CSV testleri) ayni yolu kullanmaya devam eder.
    if (req.query.format === 'xlsx') {
      // Calisma tipi (komisyon/ucret) icin yalnizca aktif kurallar gerekir.
      // Prim TUTARI bilerek yazilmiyor: REPORTS_EXPORT olan kisinin
      // COMMISSIONS_VIEW_ALL yetkisi olmayabilir.
      const commissionRules = await prisma.staffCommissionRule.findMany({
        where: { businessId, isActive: true },
        select: {
          staffId: true,
          serviceId: true,
          rateType: true,
          rateValue: true,
          isActive: true,
          basis: true,
          thresholdAmount: true,
        },
      });
      const buffer = await buildReportWorkbook({ ...base, commissionRules });
      const fileName = reportFileName(business?.name ?? 'isletme', report.from, report.to, 'xlsx');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.send(buffer);
      return;
    }

    const csv = buildReportCsv(base);

    const fileName = reportFileName(business?.name ?? 'isletme', report.from, report.to);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(csv);
  });
}

export const businessesController = new BusinessesController();
