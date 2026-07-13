import { AppError, ErrorCodes } from '../../utils/errors.js';
import { createCorrelationId, createPgAuthToken, createSecurityHash } from './tami-signing.js';
import { getTamiConfig, type TamiConfig } from './tami.config.js';
import type { CheckoutParams, CheckoutResult, PaymentProvider, VerifyResult } from './payment.provider.js';

export interface PaymentHttpTransport {
  post<T>(url: string, body: unknown, headers: Record<string, string>): Promise<T>;
}

interface TamiHostedTokenResponse {
  oneTimeToken: string;
  tokenCreateTime: string;
}

interface TamiQueryResponse {
  orderId?: string;
  status?: string;
  transactionStatus?: string;
  amount?: number | string;
  currency?: string;
  currencyCode?: string;
  [key: string]: unknown;
}

function createDefaultTransport(): PaymentHttpTransport {
  return {
    async post<T>(url: string, body: unknown, headers: Record<string, string>) {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': 'tr',
          ...headers,
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new AppError('Tami istegi basarisiz', 502, ErrorCodes.BAD_REQUEST);
      }

      return response.json() as Promise<T>;
    },
  };
}

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function normalizeCurrency(value: string | undefined) {
  return (value ?? 'TRY').toUpperCase();
}

function toKurus(amount: number | string | undefined) {
  const numeric = typeof amount === 'string' ? Number(amount) : amount ?? 0;
  return Math.round(numeric * 100);
}

function mapTamiStatus(response: TamiQueryResponse): VerifyResult['status'] {
  const status = String(response.status ?? '').toUpperCase();
  const transactionStatus = String(response.transactionStatus ?? '').toUpperCase();

  if (status === 'SUCCESS' && transactionStatus === 'AUTH') return 'paid';
  if (status === 'NOT_COMPLETE') return 'pending';
  if (status === 'FAIL' || status === 'TIME_OUT' || status === 'REVERSE') return 'failed';
  return 'failed';
}

export class TamiPaymentProvider implements PaymentProvider {
  private readonly config: TamiConfig;
  private readonly transport: PaymentHttpTransport;
  private readonly correlationIdFactory: () => string;

  constructor(input?: {
    config?: TamiConfig;
    transport?: PaymentHttpTransport;
    correlationIdFactory?: () => string;
  }) {
    this.config = input?.config ?? getTamiConfig();
    this.transport = input?.transport ?? createDefaultTransport();
    this.correlationIdFactory = input?.correlationIdFactory ?? createCorrelationId;
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    if (!params.orderId) {
      throw new AppError('Tami order id gerekli', 400, ErrorCodes.BAD_REQUEST);
    }
    if (!params.customerPhone) {
      throw new AppError('Tami icin telefon gerekli', 400, ErrorCodes.BAD_REQUEST);
    }

    const response = await this.transport.post<TamiHostedTokenResponse>(
      `${this.config.apiBaseUrl}/hosted/create-one-time-hosted-token`,
      {
        amount: params.amountKurus / 100,
        orderId: params.orderId,
        successCallbackUrl: params.successUrl,
        failCallbackUrl: params.cancelUrl,
        mobilePhoneNumber: params.customerPhone,
        data: {
          businessId: params.businessId,
          plan: params.plan,
        },
      },
      {
        correlationId: this.correlationIdFactory(),
        'PG-Auth-Token': createPgAuthToken(this.config),
      },
    );

    const createdAt = new Date(response.tokenCreateTime);

    return {
      checkoutUrl: `${this.config.portalBaseUrl}/hostedPaymentPage?token=${encodeURIComponent(response.oneTimeToken)}`,
      externalId: params.orderId,
      expiresAt: Number.isNaN(createdAt.getTime()) ? undefined : addMinutes(createdAt, 15),
    };
  }

  async verifyCheckout(externalId: string): Promise<VerifyResult> {
    const queryBody = {
      orderId: externalId,
      isTransactionDetail: true,
    };

    const response = await this.transport.post<TamiQueryResponse>(
      `${this.config.apiBaseUrl}/payment/query`,
      {
        ...queryBody,
        securityHash: createSecurityHash({
          kid: this.config.jwkKid,
          keyBase64Url: this.config.jwkKey,
          body: queryBody,
        }),
      },
      {
        correlationId: this.correlationIdFactory(),
        'PG-Api-Version': 'v3',
        'PG-Auth-Token': createPgAuthToken(this.config),
      },
    );

    return {
      status: mapTamiStatus(response),
      externalId: String(response.orderId ?? externalId),
      amountPaidKurus: toKurus(response.amount),
      currency: normalizeCurrency(response.currency ?? response.currencyCode),
      providerPayload: response,
    };
  }
}
