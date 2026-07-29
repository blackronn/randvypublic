import { prisma } from '@appointly/database';
import { AppointmentStatus, type Prisma } from '@prisma/client';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { normalizePhone, phoneVariants } from '../../utils/phone.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function positiveIntegerEnv(name: string, fallback: number, max: number): number {
  const parsed = Number(process.env[name]);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= max ? parsed : fallback;
}

export const NO_SHOW_BAN_THRESHOLD = positiveIntegerEnv('NO_SHOW_BAN_THRESHOLD', 3, 10);
export const NO_SHOW_LOOKBACK_DAYS = positiveIntegerEnv('NO_SHOW_LOOKBACK_DAYS', 90, 3650);
export const NO_SHOW_BAN_DAYS = positiveIntegerEnv('NO_SHOW_BAN_DAYS', 7, 365);

export function calculateNoShowBanUntil(
  markedAtDates: Date[],
  now = new Date(),
  options: { threshold?: number; lookbackDays?: number; banDays?: number } = {},
): Date | null {
  const threshold = options.threshold ?? NO_SHOW_BAN_THRESHOLD;
  const lookbackDays = options.lookbackDays ?? NO_SHOW_LOOKBACK_DAYS;
  const banDays = options.banDays ?? NO_SHOW_BAN_DAYS;
  const lookbackStart = now.getTime() - lookbackDays * DAY_MS;
  const recent = markedAtDates
    .filter((date) => date.getTime() >= lookbackStart && date.getTime() <= now.getTime())
    .sort((a, b) => b.getTime() - a.getTime());

  if (recent.length < threshold) return null;
  const banUntil = new Date(recent[0]!.getTime() + banDays * DAY_MS);
  return banUntil.getTime() > now.getTime() ? banUntil : null;
}

export async function assertNotNoShowBanned(input: {
  businessId: string;
  customerId?: string | null;
  phone?: string | null;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  let phone = normalizePhone(input.phone ?? '') ?? null;

  if (!phone && input.customerId) {
    const customer = await prisma.user.findUnique({
      where: { id: input.customerId },
      select: { phone: true },
    });
    phone = normalizePhone(customer?.phone ?? '') ?? null;
  }

  const identities: Prisma.AppointmentWhereInput[] = [];
  if (input.customerId) identities.push({ customerId: input.customerId });
  if (phone) {
    const variants = phoneVariants(phone);
    identities.push(
      { customer: { phone: { in: variants } } },
      { manualCustomer: { phone: { in: variants } } },
    );
  }
  if (identities.length === 0) return;

  const marked = await prisma.appointment.findMany({
    where: {
      businessId: input.businessId,
      status: AppointmentStatus.NO_SHOW,
      noShowMarkedAt: {
        not: null,
        gte: new Date(now.getTime() - NO_SHOW_LOOKBACK_DAYS * DAY_MS),
      },
      OR: identities,
    },
    select: { noShowMarkedAt: true },
    orderBy: { noShowMarkedAt: 'desc' },
    take: NO_SHOW_BAN_THRESHOLD,
  });

  const banUntil = calculateNoShowBanUntil(
    marked.flatMap((item) => item.noShowMarkedAt ? [item.noShowMarkedAt] : []),
    now,
  );
  if (!banUntil) return;

  const date = banUntil.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
  throw new AppError(
    `Art arda gelinmeyen randevular nedeniyle bu işletmeden ${date} tarihine kadar yeni randevu alınamaz`,
    403,
    ErrorCodes.FORBIDDEN,
  );
}
