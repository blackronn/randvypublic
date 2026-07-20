import crypto from 'node:crypto';
import Iyzipay from 'iyzipay';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { getIyzicoConfig, type IyzicoConfig } from './iyzico.config.js';
import type { CheckoutParams, CheckoutResult, PaymentProvider, VerifyResult } from './payment.provider.js';

interface IyzicoResultBase {
  status?: string;
  errorMessage?: string;
  errorCode?: string;
  conversationId?: string;
  signature?: string;
  [key: string]: unknown;
}

interface IyzicoInitializeResult extends IyzicoResultBase {
  token?: string;
  paymentPageUrl?: string;
}

interface IyzicoRetrieveResult extends IyzicoResultBase {
  token?: string;
  paymentStatus?: string;
  paymentId?: string;
  basketId?: string;
  currency?: string;
  paidPrice?: number | string;
  price?: number | string;
  fraudStatus?: number;
}

export interface IyzicoClientAdapter {
  initialize(request: Record<string, unknown>): Promise<IyzicoInitializeResult>;
  retrieve(request: Record<string, unknown>): Promise<IyzicoRetrieveResult>;
}

function sdkClient(config: IyzicoConfig): IyzicoClientAdapter {
  const client = new Iyzipay({ apiKey: config.apiKey, secretKey: config.secretKey, uri: config.baseUrl });
  return {
    initialize(request) {
      return new Promise((resolve, reject) => {
        client.checkoutFormInitialize.create(request as never, (error, result) => {
          if (error) reject(error);
          else resolve(result as unknown as IyzicoInitializeResult);
        });
      });
    },
    retrieve(request) {
      return new Promise((resolve, reject) => {
        client.checkoutForm.retrieve(request as never, (error, result) => {
          if (error) reject(error);
          else resolve(result as unknown as IyzicoRetrieveResult);
        });
      });
    },
  };
}

function priceString(amountKurus: number) {
  return (amountKurus / 100).toFixed(2);
}

function normalizePhone(raw: string | undefined) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 10) return `+90${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+9${digits}`;
  if (digits.length === 12 && digits.startsWith('90')) return `+${digits}`;
  throw new AppError('iyzico icin gecerli telefon numarasi gerekli', 422, ErrorCodes.VALIDATION_ERROR);
}

function verifyResponseSignature(values: unknown[], secretKey: string, signature?: string) {
  if (!signature) return false;
  const calculated = crypto
    .createHmac('sha256', secretKey)
    .update(values.map((value) => String(value ?? '')).join(':'))
    .digest('hex');
  const expected = Buffer.from(calculated, 'utf8');
  const received = Buffer.from(signature, 'utf8');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

export class IyzicoPaymentProvider implements PaymentProvider {
  private readonly config: IyzicoConfig;
  private readonly client: IyzicoClientAdapter;

  constructor(input?: { config?: IyzicoConfig; client?: IyzicoClientAdapter }) {
    this.config = input?.config ?? getIyzicoConfig();
    this.client = input?.client ?? sdkClient(this.config);
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    if (!params.orderId || !params.customerEmail || !params.customerFirstName || !params.customerLastName) {
      throw new AppError('iyzico alici bilgileri eksik', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (!params.billingAddress || !params.customerIp) {
      throw new AppError('iyzico fatura adresi eksik', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const amount = priceString(params.amountKurus);
    const fullName = `${params.customerFirstName} ${params.customerLastName}`.trim();
    const address = params.billingAddress;
    const result = await this.client.initialize({
      locale: 'tr',
      conversationId: params.orderId,
      price: amount,
      paidPrice: amount,
      currency: params.currency.toUpperCase(),
      basketId: params.orderId,
      // Randvy web paketleri otomatik yenilenen iyzico aboneligi degil;
      // Checkout Form ile tek seferde alinan dijital hizmet paketleridir.
      paymentGroup: 'PRODUCT',
      callbackUrl: params.successUrl,
      enabledInstallments: [1],
      buyer: {
        id: params.businessId,
        name: params.customerFirstName,
        surname: params.customerLastName,
        gsmNumber: normalizePhone(params.customerPhone),
        email: params.customerEmail,
        identityNumber: this.config.buyerIdentityNumber,
        registrationAddress: address.address,
        ip: params.customerIp,
        city: address.city,
        country: address.country,
        zipCode: address.zipCode,
      },
      shippingAddress: {
        contactName: fullName,
        city: address.city,
        country: address.country,
        address: address.address,
        zipCode: address.zipCode,
      },
      billingAddress: {
        contactName: fullName,
        city: address.city,
        country: address.country,
        address: address.address,
        zipCode: address.zipCode,
      },
      basketItems: [{
        id: params.plan,
        name: `Randvy ${params.plan} Isletme Aboneligi`,
        category1: 'Dijital Hizmet',
        category2: 'Isletme Aboneligi',
        itemType: 'VIRTUAL',
        price: amount,
      }],
    });

    if (result.status !== 'success' || !result.token || !result.paymentPageUrl) {
      console.warn('[iyzico] checkout formu olusturulamadi', {
        orderId: params.orderId,
        status: result.status,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
      });
      throw new AppError(result.errorMessage ?? 'iyzico odeme formu olusturulamadi', 502, ErrorCodes.BAD_REQUEST);
    }
    if (result.signature && !verifyResponseSignature([result.conversationId, result.token], this.config.secretKey, result.signature)) {
      throw new AppError('iyzico baslatma imzasi dogrulanamadi', 502, ErrorCodes.BAD_REQUEST);
    }

    return { checkoutUrl: result.paymentPageUrl, externalId: result.token };
  }

  async verifyCheckout(token: string, context?: { orderId?: string }): Promise<VerifyResult> {
    const result = await this.client.retrieve({
      locale: 'tr',
      token,
      ...(context?.orderId ? { conversationId: context.orderId } : {}),
    });
    const signatureValues = [
      result.paymentStatus,
      result.paymentId,
      result.currency,
      result.basketId,
      result.conversationId,
      result.paidPrice,
      result.price,
      result.token,
    ];
    if (result.status === 'success' && result.signature
      && !verifyResponseSignature(signatureValues, this.config.secretKey, result.signature)) {
      throw new AppError('iyzico sonuc imzasi dogrulanamadi', 502, ErrorCodes.BAD_REQUEST);
    }

    const paid = result.status === 'success'
      && result.paymentStatus === 'SUCCESS'
      && Number(result.fraudStatus ?? 1) === 1;
    if (!paid) {
      // Kart/POS bilgisi loglanmaz; yalnizca iyzico'nun tani bilgileri tutulur.
      console.warn('[iyzico] odeme reddedildi veya tamamlanamadi', {
        orderId: context?.orderId,
        status: result.status,
        paymentStatus: result.paymentStatus,
        fraudStatus: result.fraudStatus,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        paymentId: result.paymentId,
      });
    }
    return {
      status: paid ? 'paid' : 'failed',
      externalId: result.paymentId ?? token,
      amountPaidKurus: Math.round(Number(result.paidPrice ?? 0) * 100),
      currency: result.currency ?? 'TRY',
      metadata: {
        conversationId: result.conversationId ?? '',
        basketId: result.basketId ?? '',
        token: result.token ?? token,
      },
      providerPayload: result,
    };
  }
}
