import { randomBytes } from 'crypto';
import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { assertBusinessMember } from '../../lib/business-access.js';
import { isProductionRuntime } from '../../utils/runtime-env.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { needsSecretReseal, openSecret, sealSecret } from '../../utils/secret-box.js';
import { getTrustedWebBaseUrl } from '../../utils/public-url.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
].join(' ');
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TOKEN_REFRESH_MARGIN_MS = 60 * 1000;

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
};

type UserInfoResponse = {
  email?: string;
};

type GoogleEventResponse = {
  id: string;
};

function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new AppError(`${name} env eksik`, 500, ErrorCodes.INTERNAL_ERROR);
  }
  return value;
}

function getGoogleConfig() {
  return {
    clientId: getRequiredEnv('GOOGLE_CALENDAR_CLIENT_ID'),
    clientSecret: getRequiredEnv('GOOGLE_CALENDAR_CLIENT_SECRET'),
    redirectUri: getRequiredEnv('GOOGLE_CALENDAR_REDIRECT_URI'),
  };
}

function matchesConfiguredReturnUrl(candidate: URL, configuredValue: string): boolean {
  const value = configuredValue.trim();
  if (!value) return false;
  if (value.endsWith('://')) return candidate.protocol === value.toLowerCase().slice(0, -2);
  try {
    const allowed = new URL(value);
    const localDevHost = allowed.protocol === 'http:'
      && (allowed.hostname === 'localhost' || allowed.hostname === '127.0.0.1');
    if (
      candidate.protocol !== allowed.protocol
      || candidate.hostname !== allowed.hostname
      || (!localDevHost && candidate.port !== allowed.port)
    ) return false;
    const allowedPath = allowed.pathname.replace(/\/$/, '');
    return !allowedPath
      || candidate.pathname === allowedPath
      || candidate.pathname.startsWith(`${allowedPath}/`);
  } catch {
    return false;
  }
}

/**
 * Web panelinin dönüş adresi. `APP_URL` zaten dağıtımda tanımlı olduğu için
 * takvim akışı ayrıca `GOOGLE_CALENDAR_RETURN_URL_PREFIXES` ayarlanmasını
 * gerektirmez. Origin'in tamamı değil yalnızca panel yolu açılır; hesap gibi
 * diğer sayfalar dönüş hedefi olamaz.
 */
function webPanelReturnPrefix(): string | null {
  try {
    return `${getTrustedWebBaseUrl()}/business-panel`;
  } catch {
    return null;
  }
}

export function isAllowedGoogleCalendarReturnUrl(returnUrl: string): boolean {
  const configured = (process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const allowed = [
    'appointly://',
    'randvy://',
    ...(isProductionRuntime()
      ? []
      : ['exp://', 'http://localhost/', 'http://127.0.0.1/']),
    ...[webPanelReturnPrefix()].filter((value): value is string => value !== null),
    ...configured,
  ];
  try {
    const candidate = new URL(returnUrl);
    return allowed.some((value) => matchesConfiguredReturnUrl(candidate, value));
  } catch {
    return false;
  }
}

function withGoogleCalendarStatus(returnUrl: string, status: string): string {
  const separator = returnUrl.includes('?') ? '&' : '?';
  return `${returnUrl}${separator}googleCalendar=${encodeURIComponent(status)}`;
}

async function googleFetch<T>(
  url: string,
  init: RequestInit,
  errorMessage: string,
): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new AppError(
      `${errorMessage}${body ? `: ${body.slice(0, 300)}` : ''}`,
      502,
      ErrorCodes.SERVICE_UNAVAILABLE,
    );
  }
  return response.json() as Promise<T>;
}

function appointmentCustomerName(appointment: {
  customer: { firstName: string; lastName: string } | null;
  manualCustomer: { firstName: string; lastName: string | null } | null;
  walkInName: string | null;
}): string {
  if (appointment.customer) {
    return `${appointment.customer.firstName} ${appointment.customer.lastName}`.trim();
  }
  if (appointment.manualCustomer) {
    return `${appointment.manualCustomer.firstName} ${appointment.manualCustomer.lastName ?? ''}`.trim();
  }
  return appointment.walkInName ?? 'Müşteri';
}

function googleEventBody(appointment: {
  id: string;
  status: AppointmentStatus;
  startTime: Date;
  endTime: Date;
  notes: string | null;
  totalPrice: unknown;
  currency: string;
  business: {
    name: string;
    phone: string | null;
    address: { street: string; district: string | null; city: string; latitude: number | null; longitude: number | null } | null;
  };
  staff: { firstName: string; lastName: string };
  service: { name: string; durationMinutes: number };
  services?: Array<{
    durationMinutesSnapshot: number;
    sortOrder: number;
    service: { name: string };
  }>;
  customer: { firstName: string; lastName: string; phone: string | null; email: string | null } | null;
  manualCustomer: { firstName: string; lastName: string | null; phone: string | null; email: string | null } | null;
  walkInName: string | null;
}) {
  const customerName = appointmentCustomerName(appointment);
  const staffName = `${appointment.staff.firstName} ${appointment.staff.lastName}`.trim();
  const address = appointment.business.address;
  const location = address
    ? [address.street, address.district, address.city].filter(Boolean).join(', ')
    : appointment.business.name;
  const phone = appointment.customer?.phone ?? appointment.manualCustomer?.phone ?? null;
  const email = appointment.customer?.email ?? appointment.manualCustomer?.email ?? null;
  const pendingPrefix = appointment.status === AppointmentStatus.PENDING ? 'Onay bekliyor · ' : '';
  const services = appointment.services?.length
    ? appointment.services
    : [{ service: { name: appointment.service.name }, durationMinutesSnapshot: appointment.service.durationMinutes, sortOrder: 0 }];
  const serviceNames = services.map((service) => service.service.name).join(', ');
  const serviceLines = services.map((service) => `- ${service.service.name} (${service.durationMinutesSnapshot} dk)`);

  return {
    summary: `${pendingPrefix}${customerName} – ${serviceNames}`,
    location,
    description: [
      `Randvy randevusu`,
      `İşletme: ${appointment.business.name}`,
      `Personel: ${staffName}`,
      services.length > 1 ? `Hizmetler:\n${serviceLines.join('\n')}` : `Hizmet: ${serviceLines[0]?.slice(2)}`,
      `Durum: ${appointment.status}`,
      `Ücret: ${appointment.totalPrice} ${appointment.currency}`,
      phone ? `Telefon: ${phone}` : null,
      email ? `E-posta: ${email}` : null,
      appointment.notes ? `Not: ${appointment.notes}` : null,
      `apptId:${appointment.id}`,
    ].filter(Boolean).join('\n'),
    start: {
      dateTime: appointment.startTime.toISOString(),
      timeZone: 'Europe/Istanbul',
    },
    end: {
      dateTime: appointment.endTime.toISOString(),
      timeZone: 'Europe/Istanbul',
    },
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: 30 }],
    },
  };
}

async function refreshAccessTokenIfNeeded(connection: {
  id: string;
  accessToken: string;
  refreshToken: string;
  expiryDate: Date;
}) {
  const accessToken = openSecret(connection.accessToken);
  const refreshToken = openSecret(connection.refreshToken);

  if (connection.expiryDate.getTime() - Date.now() > ACCESS_TOKEN_REFRESH_MARGIN_MS) {
    if (needsSecretReseal(connection.accessToken) || needsSecretReseal(connection.refreshToken)) {
      await prisma.googleCalendarConnection.update({
        where: { id: connection.id },
        data: {
          accessToken: sealSecret(accessToken),
          refreshToken: sealSecret(refreshToken),
        },
      });
    }
    return accessToken;
  }

  const config = getGoogleConfig();
  const token = await googleFetch<TokenResponse>(
    GOOGLE_TOKEN_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    },
    'Google access token yenilenemedi',
  );

  await prisma.googleCalendarConnection.update({
    where: { id: connection.id },
    data: {
      accessToken: sealSecret(token.access_token),
      refreshToken: sealSecret(refreshToken),
      expiryDate: new Date(Date.now() + token.expires_in * 1000),
      scope: token.scope,
      tokenType: token.token_type,
    },
  });

  return token.access_token;
}

async function googleCalendarRequest<T>(
  accessToken: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  return googleFetch<T>(
    `${GOOGLE_CALENDAR_API}${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    },
    'Google Calendar isteği başarısız',
  );
}

async function getUserStaffForBusiness(userId: string, businessId: string) {
  return prisma.staff.findFirst({
    where: { userId, businessId, isActive: true },
    select: { id: true },
  });
}

export async function getGoogleCalendarStatus(userId: string, role: string, businessId: string) {
  await assertBusinessMember(businessId, userId, role);
  const connection = await prisma.googleCalendarConnection.findUnique({
    where: { userId_businessId: { userId, businessId } },
    select: {
      id: true,
      googleEmail: true,
      calendarId: true,
      updatedAt: true,
      staffId: true,
    },
  });

  return {
    connected: !!connection,
    connection,
  };
}

export async function createGoogleCalendarAuthUrl(input: {
  userId: string;
  role: string;
  businessId: string;
  returnUrl: string;
}) {
  await assertBusinessMember(input.businessId, input.userId, input.role);
  if (!isAllowedGoogleCalendarReturnUrl(input.returnUrl)) {
    throw new AppError('Geçersiz dönüş adresi', 400, ErrorCodes.BAD_REQUEST);
  }

  const config = getGoogleConfig();
  const state = randomBytes(24).toString('hex');
  await prisma.googleCalendarOAuthState.create({
    data: {
      state,
      userId: input.userId,
      businessId: input.businessId,
      returnUrl: input.returnUrl,
      expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS),
    },
  });

  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_SCOPES);
  url.searchParams.set('state', state);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');

  return { authUrl: url.toString() };
}

export async function handleGoogleCalendarCallback(query: {
  code?: string;
  state?: string;
  error?: string;
}) {
  const fallbackReturnUrl = process.env.GOOGLE_CALENDAR_FALLBACK_RETURN_URL ?? 'appointly://business-panel?tab=calendar';
  if (query.error) {
    return withGoogleCalendarStatus(fallbackReturnUrl, 'error');
  }
  if (!query.code || !query.state) {
    return withGoogleCalendarStatus(fallbackReturnUrl, 'missing');
  }

  const oauthState = await prisma.googleCalendarOAuthState.findUnique({
    where: { state: query.state },
  });
  if (!oauthState || oauthState.usedAt || oauthState.expiresAt < new Date()) {
    return withGoogleCalendarStatus(fallbackReturnUrl, 'expired');
  }

  const config = getGoogleConfig();
  const token = await googleFetch<TokenResponse>(
    GOOGLE_TOKEN_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code: query.code,
        grant_type: 'authorization_code',
        redirect_uri: config.redirectUri,
      }).toString(),
    },
    'Google token alınamadı',
  );

  const existing = await prisma.googleCalendarConnection.findUnique({
    where: {
      userId_businessId: {
        userId: oauthState.userId,
        businessId: oauthState.businessId,
      },
    },
    select: { refreshToken: true },
  });
  const refreshToken = token.refresh_token
    ?? (existing?.refreshToken ? openSecret(existing.refreshToken) : undefined);
  if (!refreshToken) {
    throw new AppError('Google refresh token alınamadı; lütfen erişimi tekrar onaylayın', 400, ErrorCodes.BAD_REQUEST);
  }

  const userInfo = await googleFetch<UserInfoResponse>(
    GOOGLE_USERINFO_URL,
    { headers: { Authorization: `Bearer ${token.access_token}` } },
    'Google kullanıcı bilgisi alınamadı',
  );
  const staff = await getUserStaffForBusiness(oauthState.userId, oauthState.businessId);

  const connection = await prisma.googleCalendarConnection.upsert({
    where: {
      userId_businessId: {
        userId: oauthState.userId,
        businessId: oauthState.businessId,
      },
    },
    create: {
      userId: oauthState.userId,
      businessId: oauthState.businessId,
      staffId: staff?.id ?? null,
      googleEmail: userInfo.email ?? null,
      calendarId: 'primary',
      accessToken: sealSecret(token.access_token),
      refreshToken: sealSecret(refreshToken),
      scope: token.scope,
      tokenType: token.token_type,
      expiryDate: new Date(Date.now() + token.expires_in * 1000),
    },
    update: {
      staffId: staff?.id ?? null,
      googleEmail: userInfo.email ?? null,
      accessToken: sealSecret(token.access_token),
      refreshToken: sealSecret(refreshToken),
      scope: token.scope,
      tokenType: token.token_type,
      expiryDate: new Date(Date.now() + token.expires_in * 1000),
    },
  });

  await prisma.googleCalendarOAuthState.update({
    where: { id: oauthState.id },
    data: { usedAt: new Date() },
  });

  void syncUpcomingAppointmentsForConnection(connection.id).catch(() => undefined);

  const redirect = new URL(oauthState.returnUrl);
  redirect.searchParams.set('googleCalendar', 'success');
  return redirect.toString();
}

export async function disconnectGoogleCalendar(userId: string, role: string, businessId: string) {
  await assertBusinessMember(businessId, userId, role);
  await prisma.googleCalendarConnection.deleteMany({
    where: { userId, businessId },
  });
  return { connected: false };
}

async function deleteGoogleEventIfExists(appointmentId: string, connectionId: string, accessToken: string, calendarId: string) {
  const existingEvent = await prisma.googleCalendarEvent.findUnique({
    where: { appointmentId_connectionId: { appointmentId, connectionId } },
  });
  if (!existingEvent) return;

  const response = await fetch(
    `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(existingEvent.googleEventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    const body = await response.text().catch(() => '');
    throw new AppError(`Google Calendar event silinemedi${body ? `: ${body.slice(0, 300)}` : ''}`, 502, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  await prisma.googleCalendarEvent.delete({ where: { id: existingEvent.id } });
}

export async function syncAppointmentToGoogleCalendar(appointmentId: string) {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      business: { include: { address: true } },
      staff: { select: { id: true, userId: true, firstName: true, lastName: true } },
      service: { select: { name: true, durationMinutes: true } },
      services: {
        orderBy: { sortOrder: 'asc' },
        select: {
          durationMinutesSnapshot: true,
          sortOrder: true,
          service: { select: { name: true } },
        },
      },
      customer: { select: { firstName: true, lastName: true, phone: true, email: true } },
      manualCustomer: { select: { firstName: true, lastName: true, phone: true, email: true } },
    },
  });
  if (!appointment?.staff.userId) return null;

  const connection = await prisma.googleCalendarConnection.findUnique({
    where: {
      userId_businessId: {
        userId: appointment.staff.userId,
        businessId: appointment.businessId,
      },
    },
  });
  if (!connection) return null;

  const accessToken = await refreshAccessTokenIfNeeded(connection);
  const terminalStatuses: AppointmentStatus[] = [
    AppointmentStatus.CANCELLED_BY_BUSINESS,
    AppointmentStatus.CANCELLED_BY_CUSTOMER,
    AppointmentStatus.NO_SHOW,
  ];

  if (terminalStatuses.includes(appointment.status)) {
    await deleteGoogleEventIfExists(appointment.id, connection.id, accessToken, connection.calendarId);
    return { synced: false, deleted: true };
  }

  const body = googleEventBody(appointment);
  const existingEvent = await prisma.googleCalendarEvent.findUnique({
    where: {
      appointmentId_connectionId: {
        appointmentId: appointment.id,
        connectionId: connection.id,
      },
    },
  });

  if (existingEvent) {
    const response = await fetch(
      `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(connection.calendarId)}/events/${encodeURIComponent(existingEvent.googleEventId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );

    if (response.status !== 404 && response.status !== 410) {
      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new AppError(`Google Calendar event güncellenemedi${errorBody ? `: ${errorBody.slice(0, 300)}` : ''}`, 502, ErrorCodes.SERVICE_UNAVAILABLE);
      }
      return { synced: true, updated: true };
    }

    await prisma.googleCalendarEvent.delete({ where: { id: existingEvent.id } });
  }

  const created = await googleCalendarRequest<GoogleEventResponse>(
    accessToken,
    `/calendars/${encodeURIComponent(connection.calendarId)}/events`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );

  await prisma.googleCalendarEvent.create({
    data: {
      appointmentId: appointment.id,
      connectionId: connection.id,
      userId: connection.userId,
      businessId: connection.businessId,
      googleEventId: created.id,
    },
  });

  return { synced: true, created: true };
}

export async function syncUpcomingAppointmentsForConnection(connectionId: string) {
  const connection = await prisma.googleCalendarConnection.findUnique({
    where: { id: connectionId },
    select: { userId: true, businessId: true, staffId: true },
  });
  if (!connection?.staffId) return { synced: 0 };

  const appointments = await prisma.appointment.findMany({
    where: {
      businessId: connection.businessId,
      staffId: connection.staffId,
      startTime: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      status: {
        in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED, AppointmentStatus.COMPLETED],
      },
    },
    select: { id: true },
    orderBy: { startTime: 'asc' },
    take: 250,
  });

  let synced = 0;
  for (const appointment of appointments) {
    try {
      await syncAppointmentToGoogleCalendar(appointment.id);
      synced += 1;
    } catch {
      // Toplu senkron tek randevudaki Google hatasına takılmasın.
    }
  }
  return { synced };
}
