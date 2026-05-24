import { prisma } from '@appointly/database';
import admin from 'firebase-admin';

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
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert({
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

export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  try {
    if (!initFirebase()) {
      console.log('[push] Firebase yapılandırılmamış, atlanıyor:', { userId, title });
      return;
    }

    const tokens = await prisma.deviceToken.findMany({
      where: { userId, isActive: true },
      select: { id: true, token: true },
    });

    if (tokens.length === 0) {
      console.log('[push] Aktif token yok:', userId);
      return;
    }

    const response = await admin.messaging().sendEachForMulticast({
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

    console.log('[push] Gönderildi:', {
      userId,
      success: response.successCount,
      failure: response.failureCount,
    });
  } catch (err) {
    console.error('[push] Gönderim hatası:', err);
  }
}
