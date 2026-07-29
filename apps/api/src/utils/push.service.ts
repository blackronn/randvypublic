import { prisma } from '@appointly/database';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

let firebaseInitialized = false;

function initFirebase(): boolean {
  if (firebaseInitialized) return true;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    return false;
  }

  try {
    if (!getApps().length) {
      initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
    }
    firebaseInitialized = true;
    console.log('[push] Firebase Admin başlatıldı');
    return true;
  } catch (err) {
    console.error('[push] Firebase başlatma hatası:', err);
    return false;
  }
}

function isExpoPushToken(token: string): boolean {
  return /^ExponentPushToken\[[^\]]+\]$/.test(token) || /^ExpoPushToken\[[^\]]+\]$/.test(token);
}

async function sendExpoPushNotifications(
  tokens: Array<{ id: string; token: string }>,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  if (tokens.length === 0) return;

  const response = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      tokens.map(({ token }) => ({
        to: token,
        title,
        body,
        data: data ?? {},
        sound: 'default',
        priority: 'high',
      })),
    ),
  });

  const payload = (await response.json().catch(() => null)) as
    | { data?: Array<{ status?: string; details?: { error?: string }; message?: string }> }
    | null;

  if (!response.ok) {
    console.warn('[push] Expo push isteği başarısız:', response.status, payload);
    return;
  }

  const invalidTokenIds: string[] = [];
  payload?.data?.forEach((ticket, index) => {
    if (ticket.status === 'error') {
      console.warn('[push] Expo token hatası:', ticket.details?.error, ticket.message);
      if (ticket.details?.error === 'DeviceNotRegistered') {
        invalidTokenIds.push(tokens[index].id);
      }
    }
  });

  if (invalidTokenIds.length > 0) {
    await prisma.deviceToken.updateMany({
      where: { id: { in: invalidTokenIds } },
      data: { isActive: false },
    });
    console.log('[push] Geçersiz Expo tokenlar deaktive edildi:', invalidTokenIds.length);
  }

  console.log('[push] Expo gönderildi:', {
    success: (payload?.data ?? []).filter((ticket) => ticket.status !== 'error').length,
    failure: invalidTokenIds.length,
  });
}

async function sendFirebasePushNotifications(
  tokens: Array<{ id: string; token: string }>,
  userId: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  if (tokens.length === 0) return;

  if (!initFirebase()) {
    console.log('[push] Firebase yapılandırılmamış, atlanıyor:', { userId, title });
    return;
  }

  const response = await getMessaging().sendEachForMulticast({
    tokens: tokens.map((t) => t.token),
    notification: { title, body },
    data: data ?? {},
  });

  const invalidTokenIds: string[] = [];

  response.responses.forEach((res, index) => {
    if (!res.success) {
      const code = res.error?.code;
      console.warn('[push] Token hatası:', code, res.error?.message);
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        invalidTokenIds.push(tokens[index].id);
      }
    }
  });

  if (invalidTokenIds.length > 0) {
    await prisma.deviceToken.updateMany({
      where: { id: { in: invalidTokenIds } },
      data: { isActive: false },
    });
    console.log('[push] Geçersiz tokenlar deaktive edildi:', invalidTokenIds.length);
  }

  console.log('[push] Firebase gönderildi:', {
    userId,
    success: response.successCount,
    failure: response.failureCount,
  });
}

export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  try {
    const tokens = await prisma.deviceToken.findMany({
      where: { userId, isActive: true },
      select: { id: true, token: true },
    });

    if (tokens.length === 0) {
      console.log('[push] Aktif token yok:', userId);
      return;
    }

    const expoTokens = tokens.filter((item) => isExpoPushToken(item.token));
    const firebaseTokens = tokens.filter((item) => !isExpoPushToken(item.token));

    await sendExpoPushNotifications(expoTokens, title, body, data);
    await sendFirebasePushNotifications(firebaseTokens, userId, title, body, data);
  } catch (err) {
    console.error('[push] Gönderim hatası:', err);
  }
}
