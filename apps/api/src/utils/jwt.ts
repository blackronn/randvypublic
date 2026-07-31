import { createHash, randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import { prisma } from '@appointly/database';

// Güvenlik: JWT_SECRET şart. Yokken zayıf bir fallback kullanmak yerine boot'ta hata fırlat.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  throw new Error(
    'JWT_SECRET ortam değişkeni gerekli ve en az 16 karakter olmalı. Boot iptal edildi.',
  );
}
const JWT_SECRET = process.env.JWT_SECRET;
const ACCESS_EXPIRES_IN =
  (process.env.JWT_ACCESS_EXPIRES_IN ?? '15m') as SignOptions['expiresIn'];
const REFRESH_EXPIRES_IN =
  (process.env.JWT_REFRESH_EXPIRES_IN ?? '7d') as SignOptions['expiresIn'];

// Refresh token DB'de düz metin yerine SHA-256 hash olarak saklanır. DB sızıntısında
// token'ların kullanılması engellenir (hash → token reversal pratikte mümkün değil).
function hashRefresh(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

interface StoredSession {
  id: string;
  tokenHash: string;
  expiresAt: string;
}

interface StoredSessionState {
  version: 1;
  sessions: StoredSession[];
}

const MAX_SESSIONS_PER_USER = 10;

function parseSessionState(value: string | null): StoredSessionState | null {
  if (!value?.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(value) as Partial<StoredSessionState>;
    if (parsed.version !== 1 || !Array.isArray(parsed.sessions)) return null;
    return {
      version: 1,
      sessions: parsed.sessions.filter(
        (session): session is StoredSession =>
          typeof session?.id === 'string'
          && typeof session?.tokenHash === 'string'
          && typeof session?.expiresAt === 'string',
      ),
    };
  } catch {
    return null;
  }
}

async function updateSessionState(
  userId: string,
  updater: (sessions: StoredSession[]) => StoredSession[],
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Ayni kullanici icin eszamanli mobil/web girislerinin birbirini ezmesini engeller.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { refreshToken: true },
    });
    if (!user) throw new Error('USER_NOT_FOUND');

    const current = parseSessionState(user.refreshToken)?.sessions ?? [];
    const next: StoredSessionState = { version: 1, sessions: updater(current) };
    await tx.user.update({
      where: { id: userId },
      data: { refreshToken: JSON.stringify(next) },
    });
  });
}

export interface JwtPayload {
  userId: string;
  email: string;
  role: string;
  sessionId?: string;
  tokenId?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function generateTokens(
  userId: string,
  email: string,
  role: string,
  existingSessionId?: string,
): Promise<TokenPair> {
  const sessionId = existingSessionId ?? randomUUID();
  const payload: JwtPayload = { userId, email, role, sessionId, tokenId: randomUUID() };

  const accessToken = jwt.sign(payload, JWT_SECRET, {
    expiresIn: ACCESS_EXPIRES_IN,
  });

  const refreshToken = jwt.sign(payload, JWT_SECRET, {
    expiresIn: REFRESH_EXPIRES_IN,
  });

  return storeRefreshToken(userId, sessionId, refreshToken).then(() => ({
    accessToken,
    refreshToken,
  }));
}

// Her cihaz/tarayici ayri session kaydina sahiptir. Mevcut DB alaninda sinirli
// bir hash listesi tutulur; tokenlar hicbir zaman duz metin kaydedilmez.
async function storeRefreshToken(userId: string, sessionId: string, token: string): Promise<void> {
  const decoded = jwt.decode(token) as (JwtPayload & { exp?: number }) | null;
  if (!decoded?.exp) throw new Error('REFRESH_TOKEN_EXP_MISSING');

  const now = Date.now();
  const nextSession: StoredSession = {
    id: sessionId,
    tokenHash: hashRefresh(token),
    expiresAt: new Date(decoded.exp * 1000).toISOString(),
  };
  await updateSessionState(userId, (sessions) => [
    ...sessions.filter(
      (session) => session.id !== sessionId && Date.parse(session.expiresAt) > now,
    ),
    nextSession,
  ].slice(-MAX_SESSIONS_PER_USER));
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
  return decoded;
}

export async function verifyRefreshToken(token: string): Promise<JwtPayload> {
  const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: { refreshToken: true },
  });

  if (decoded.sessionId) {
    const session = parseSessionState(user?.refreshToken ?? null)?.sessions.find(
      (item) => item.id === decoded.sessionId,
    );
    if (
      !session
      || Date.parse(session.expiresAt) <= Date.now()
      || session.tokenHash !== hashRefresh(token)
    ) {
      throw new Error('INVALID_REFRESH_TOKEN');
    }
    return decoded;
  }

  // Degisiklikten once uretilmis tek refresh token icin geriye uyumluluk.
  if (!user?.refreshToken || user.refreshToken !== hashRefresh(token)) {
    throw new Error('INVALID_REFRESH_TOKEN');
  }

  return decoded;
}

export async function revokeRefreshToken(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { refreshToken: null } });
}

export async function revokeSession(userId: string, sessionId?: string): Promise<void> {
  if (!sessionId) {
    await revokeRefreshToken(userId);
    return;
  }
  await updateSessionState(userId, (sessions) =>
    sessions.filter((session) => session.id !== sessionId),
  );
}

export async function getActiveSessionIds(userId: string): Promise<Set<string>> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { refreshToken: true },
  });
  const now = Date.now();
  const sessions = parseSessionState(user?.refreshToken ?? null)?.sessions ?? [];
  return new Set(
    sessions
      .filter((session) => Date.parse(session.expiresAt) > now)
      .map((session) => session.id),
  );
}
