import jwt from 'jsonwebtoken';
import { redis } from '../lib/redis.js';

const JWT_SECRET = process.env.JWT_SECRET ?? 'development-secret-change-me';
const ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN ?? '15m';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN ?? '7d';
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface JwtPayload {
  userId: string;
  email: string;
  role: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

function refreshTokenKey(userId: string): string {
  return `refresh_token:${userId}`;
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

async function storeRefreshToken(userId: string, token: string): Promise<void> {
  await redis.set(refreshTokenKey(userId), token, 'EX', REFRESH_TTL_SECONDS);
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
  return decoded;
}

export async function verifyRefreshToken(token: string): Promise<JwtPayload> {
  const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
  const stored = await redis.get(refreshTokenKey(decoded.userId));

  if (!stored || stored !== token) {
    throw new Error('INVALID_REFRESH_TOKEN');
  }

  return decoded;
}

export async function revokeRefreshToken(userId: string): Promise<void> {
  await redis.del(refreshTokenKey(userId));
}
