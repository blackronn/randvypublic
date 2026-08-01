import { AppError, ErrorCodes } from '../../utils/errors.js';

export interface IyzicoConfig {
  apiKey: string;
  secretKey: string;
  baseUrl: string;
  buyerIdentityNumber: string;
  subscriptionProductName: string;
}

export function getIyzicoConfig(env: NodeJS.ProcessEnv = process.env): IyzicoConfig {
  const apiKey = env.IYZICO_API_KEY?.trim();
  const secretKey = env.IYZICO_SECRET_KEY?.trim();
  const baseUrl = (env.IYZICO_BASE_URL ?? 'https://sandbox-api.iyzipay.com').trim().replace(/\/$/, '');
  const buyerIdentityNumber = (env.IYZICO_BUYER_IDENTITY_NUMBER ?? '11111111111').trim();
  const subscriptionProductName = (env.IYZICO_SUBSCRIPTION_PRODUCT_NAME ?? 'Randvy Business Subscription').trim();

  if (!apiKey || !secretKey) {
    throw new AppError(
      'iyzico API anahtarlari ayarlanmamis',
      503,
      ErrorCodes.SERVICE_UNAVAILABLE,
    );
  }

  if (!/^https:\/\//i.test(baseUrl)) {
    throw new AppError('IYZICO_BASE_URL HTTPS olmali', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  if (!/^\d{10,11}$/.test(buyerIdentityNumber)) {
    throw new AppError('IYZICO_BUYER_IDENTITY_NUMBER gecersiz', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  if (!subscriptionProductName) {
    throw new AppError('IYZICO_SUBSCRIPTION_PRODUCT_NAME gecersiz', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }

  return { apiKey, secretKey, baseUrl, buyerIdentityNumber, subscriptionProductName };
}

export function getIyzicoWebhookConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = getIyzicoConfig(env);
  const merchantId = env.IYZICO_MERCHANT_ID?.trim();
  if (!merchantId || !/^\d+$/.test(merchantId)) {
    throw new AppError('IYZICO_MERCHANT_ID ayari eksik veya gecersiz', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return { ...config, merchantId };
}
