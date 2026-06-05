import jwt from 'jsonwebtoken';
import { prisma } from '@appointly/database';

const JWT_SECRET = process.env.JWT_SECRET ?? 'development-secret-change-me';
const ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN ?? '15m';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN ?? '7d';

export interface JwtPayload {
  userId: string;
  email: string;
  role: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function generateTokens(userId: string, email: string, role: string): Promise<TokenPair> {
  const payload: JwtPayload = { userId, email, role };

  const accessToken = jwt.sign(payload, JWT_SECRET, {
    expiresIn: ACCESS_EXPIRES_IN,
  });

  const refreshToken = jwt.sign(payload, JWT_SECRET, {
    expiresIn: REFRESH_EXPIRES_IN,
  });

  return storeRefreshToken(userId, refreshToken).then(() => ({
    accessToken,
    refreshToken,
  }));
}

// Refresh token kullanıcı başına Cloud SQL'de saklanır (eski Redis yerine).
// Yeni giriş eski token'ı geçersiz kılar = tek oturum yenileme semantiği korunur.
async function storeRefreshToken(userId: string, token: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken: token },
  });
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

  if (!user?.refreshToken || user.refreshToken !== token) {
    throw new Error('INVALID_REFRESH_TOKEN');
  }

  return decoded;
}

export async function revokeRefreshToken(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken: null },
  });
}
