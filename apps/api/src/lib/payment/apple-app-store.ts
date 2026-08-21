import jwt from 'jsonwebtoken';
import { createPrivateKey } from 'node:crypto';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { isProductionRuntime as detectProductionRuntime } from '../../utils/runtime-env.js';

const PRODUCT_TO_PLAN = {
  'com.randvy.business.monthly': 'MONTHLY',
  'com.randvy.business.quarterly': 'QUARTERLY',
  'com.randvy.business.biannual': 'BIANNUAL',
  'com.randvy.business.annual': 'ANNUAL',
} as const;

export type AppleProductId = keyof typeof PRODUCT_TO_PLAN;
export type AppleSubscriptionPlan = (typeof PRODUCT_TO_PLAN)[AppleProductId];

type AppleEnvironment = 'Production' | 'Sandbox';

type AppleTransactionPayload = {
  transactionId: string;
  originalTransactionId?: string;
  bundleId: string;
  productId: string;
  type?: string;
  purchaseDate: number;
  expiresDate?: number;
  revocationDate?: number;
  environment?: AppleEnvironment;
  offerType?: number;
  offerIdentifier?: string;
};

type TransactionResponse = {
  signedTransactionInfo: string;
};

function requireEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new AppError(`${name} ayari eksik`, 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return value;
}

function getPrivateKey() {
  const raw = requireEnv('APPLE_PRIVATE_KEY').replace(/^['"]|['"]$/g, '').trim();
  const normalized = raw.includes('BEGIN PRIVATE KEY')
    ? raw.replace(/\\n/g, '\n')
    : Buffer.from(raw, 'base64').toString('utf8').replace(/\\n/g, '\n').trim();

  try {
    createPrivateKey(normalized);
  } catch {
    throw new AppError(
      'APPLE_PRIVATE_KEY gecersiz. App Store Connect .p8 dosyasinin tamamini veya base64 halini girin.',
      503,
      ErrorCodes.SERVICE_UNAVAILABLE,
    );
  }

  return normalized;
}

function appStoreJwt() {
  const issuerId = requireEnv('APPLE_ISSUER_ID');
  const keyId = requireEnv('APPLE_KEY_ID');
  const bundleId = requireEnv('APPLE_BUNDLE_ID');

  return jwt.sign(
    {
      iss: issuerId,
      aud: 'appstoreconnect-v1',
      bid: bundleId,
    },
    getPrivateKey(),
    {
      algorithm: 'ES256',
      keyid: keyId,
      expiresIn: '5m',
    },
  );
}

function decodeBase64UrlJson<T>(value: string): T {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

export function decodeAppleSignedTransaction(signedTransactionInfo: string) {
  const [, payload] = signedTransactionInfo.split('.');
  if (!payload) {
    throw new AppError('Apple transaction imzasi gecersiz', 400, ErrorCodes.BAD_REQUEST);
  }
  return decodeBase64UrlJson<AppleTransactionPayload>(payload);
}

async function fetchTransactionFrom(baseUrl: string, transactionId: string) {
  const token = appStoreJwt();
  const response = await fetch(`${baseUrl}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) as TransactionResponse & { errorCode?: number; errorMessage?: string } : null;
  if (!response.ok) {
    const message = data?.errorMessage ?? `Apple transaction dogrulanamadi (${response.status})`;
    throw new AppError(message, response.status >= 500 ? 502 : 400, ErrorCodes.BAD_REQUEST);
  }
  if (!data?.signedTransactionInfo) {
    throw new AppError('Apple transaction yaniti eksik', 502, ErrorCodes.BAD_REQUEST);
  }
  return data.signedTransactionInfo;
}

export function applePlanForProduct(productId: string): AppleSubscriptionPlan {
  // RevenueCat, Google Play ürünlerini `productId:basePlanId` biçiminde
  // gönderebilir. App Store kimliklerinde `:` bulunmadığından iki platform da
  // aynı eşlemeyi güvenle kullanabilir.
  const normalizedProductId = productId.split(':', 1)[0];
  const plan = PRODUCT_TO_PLAN[normalizedProductId as AppleProductId];
  if (!plan) {
    throw new AppError('Apple urun ID gecersiz', 400, ErrorCodes.BAD_REQUEST);
  }
  return plan;
}

export async function verifyAppleSubscriptionTransaction(transactionId: string) {
  const mode = (process.env.APPLE_APP_STORE_ENV ?? 'auto').trim().toLowerCase();
  const isProductionRuntime = detectProductionRuntime();
  const productionUrl = 'https://api.storekit.itunes.apple.com';
  const sandboxUrl = 'https://api.storekit-sandbox.itunes.apple.com';

  let signedTransactionInfo: string;
  if (isProductionRuntime && mode === 'sandbox') {
    throw new AppError(
      'Production ortaminda Apple sandbox dogrulamasi kullanilamaz',
      503,
      ErrorCodes.SERVICE_UNAVAILABLE,
    );
  }

  if (mode === 'sandbox') {
    signedTransactionInfo = await fetchTransactionFrom(sandboxUrl, transactionId);
  } else if (mode === 'production' || isProductionRuntime) {
    // Production calisma ortaminda `auto`, sandbox'a geri dusmez. Apple production
    // sorgusunun gecici olarak basarisiz olmasi test satin alimini gercek erisime
    // donusturmemeli.
    signedTransactionInfo = await fetchTransactionFrom(productionUrl, transactionId);
  } else {
    try {
      signedTransactionInfo = await fetchTransactionFrom(productionUrl, transactionId);
    } catch {
      signedTransactionInfo = await fetchTransactionFrom(sandboxUrl, transactionId);
    }
  }

  const payload = decodeAppleSignedTransaction(signedTransactionInfo);
  const bundleId = requireEnv('APPLE_BUNDLE_ID');

  if (payload.bundleId !== bundleId) {
    throw new AppError('Apple bundle ID uyusmuyor', 400, ErrorCodes.BAD_REQUEST);
  }
  if (payload.transactionId !== transactionId) {
    throw new AppError('Apple transaction ID uyusmuyor', 400, ErrorCodes.BAD_REQUEST);
  }
  if (isProductionRuntime && payload.environment !== 'Production') {
    throw new AppError(
      'Apple sandbox transaction production ortaminda kullanilamaz',
      400,
      ErrorCodes.BAD_REQUEST,
    );
  }
  if (payload.revocationDate) {
    throw new AppError('Apple aboneligi iptal/iade edilmis', 400, ErrorCodes.BAD_REQUEST);
  }
  if (!payload.expiresDate || payload.expiresDate <= Date.now()) {
    throw new AppError('Apple aboneliginin suresi dolmus', 400, ErrorCodes.BAD_REQUEST);
  }

  return {
    signedTransactionInfo,
    transaction: payload,
    plan: applePlanForProduct(payload.productId),
    purchaseDate: new Date(payload.purchaseDate),
    expiresDate: new Date(payload.expiresDate),
  };
}
