import Iyzipay from 'iyzipay';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { getIyzicoConfig, type IyzicoConfig } from './iyzico.config.js';
import type {
  CheckoutParams,
  CheckoutResult,
  PaymentProvider,
  ProviderSubscriptionData,
  VerifyResult,
} from './payment.provider.js';

interface IyzicoResultBase {
  status?: string;
  errorMessage?: string;
  errorCode?: string;
  conversationId?: string;
  token?: string;
  systemTime?: number;
  [key: string]: unknown;
}

interface IyzicoProduct {
  referenceCode: string;
  name: string;
  status?: string;
}

interface IyzicoPricingPlan {
  referenceCode: string;
  productReferenceCode?: string;
  name: string;
  price: number | string;
  currencyCode: string;
  paymentInterval: string;
  paymentIntervalCount?: number;
  status?: string;
}

interface IyzicoPaymentAttempt {
  conversationId?: string;
  createdDate?: number;
  paymentId?: number | string;
  paymentStatus?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface IyzicoSubscriptionOrderDetails {
  referenceCode: string;
  price: number;
  currencyCode: string;
  startPeriod: Date;
  endPeriod: Date;
  orderStatus: string;
  paymentAttempts: IyzicoPaymentAttempt[];
}

export interface IyzicoSubscriptionDetails {
  referenceCode: string;
  customerReferenceCode: string;
  pricingPlanReferenceCode: string;
  subscriptionStatus: string;
  startDate: Date;
  endDate: Date | null;
  orders: IyzicoSubscriptionOrderDetails[];
  raw: Record<string, unknown>;
}

interface IyzicoSubscriptionResultData {
  referenceCode?: string;
  customerReferenceCode?: string;
  pricingPlanReferenceCode?: string;
  subscriptionStatus?: string;
  startDate?: number | string;
  endDate?: number | string;
  orders?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

interface IyzicoInitializeResult extends IyzicoResultBase {
  checkoutFormContent?: string;
  tokenExpireTime?: number;
  data?: unknown;
}

interface IyzicoRetrieveResult extends IyzicoResultBase {
  data?: IyzicoSubscriptionResultData;
}

type IyzicoListResult<T> = IyzicoResultBase & {
  data?: { items?: T[] };
};

type IyzicoItemResult<T> = IyzicoResultBase & { data?: T };

export interface IyzicoClientAdapter {
  initializeSubscription(request: Record<string, unknown>): Promise<IyzicoInitializeResult>;
  retrieveSubscriptionCheckout(request: Record<string, unknown>): Promise<IyzicoRetrieveResult>;
  createProduct(request: Record<string, unknown>): Promise<IyzicoItemResult<IyzicoProduct>>;
  listProducts(request: Record<string, unknown>): Promise<IyzicoListResult<IyzicoProduct>>;
  createPricingPlan(request: Record<string, unknown>): Promise<IyzicoItemResult<IyzicoPricingPlan>>;
  listPricingPlans(request: Record<string, unknown>): Promise<IyzicoListResult<IyzicoPricingPlan>>;
  retrieveSubscription(request: Record<string, unknown>): Promise<IyzicoRetrieveResult>;
  cancelSubscription(request: Record<string, unknown>): Promise<IyzicoResultBase>;
  retrySubscriptionPayment(request: Record<string, unknown>): Promise<IyzicoResultBase>;
}

type SdkCallback<T> = (error: unknown, result: T) => void;

function sdkCall<T>(invoke: (callback: SdkCallback<T>) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    invoke((error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

function sdkClient(config: IyzicoConfig): IyzicoClientAdapter {
  const client = new Iyzipay({ apiKey: config.apiKey, secretKey: config.secretKey, uri: config.baseUrl });
  return {
    initializeSubscription: (request) => sdkCall((callback) => {
      client.subscriptionCheckoutForm.initialize(request as never, callback as never);
    }),
    retrieveSubscriptionCheckout: (request) => sdkCall((callback) => {
      client.subscriptionCheckoutForm.retrieve(request as never, callback as never);
    }),
    createProduct: (request) => sdkCall((callback) => {
      client.subscriptionProduct.create(request as never, callback as never);
    }),
    listProducts: (request) => sdkCall((callback) => {
      client.subscriptionProduct.retrieveList(request as never, callback as never);
    }),
    createPricingPlan: (request) => sdkCall((callback) => {
      client.subscriptionPricingPlan.create(request as never, callback as never);
    }),
    listPricingPlans: (request) => sdkCall((callback) => {
      client.subscriptionPricingPlan.retrieveList(request as never, callback as never);
    }),
    retrieveSubscription: (request) => sdkCall((callback) => {
      client.subscription.retrieve(request as never, callback as never);
    }),
    cancelSubscription: (request) => sdkCall((callback) => {
      client.subscription.cancel(request as never, callback as never);
    }),
    retrySubscriptionPayment: (request) => sdkCall((callback) => {
      client.subscriptionPayment.retry(request as never, callback as never);
    }),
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

function requireSuccess<T extends IyzicoResultBase>(result: T, fallbackMessage: string): T {
  if (result.status !== 'success') {
    throw new AppError(result.errorMessage ?? fallbackMessage, 502, ErrorCodes.BAD_REQUEST);
  }
  return result;
}

function dateFromIyzico(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    const date = Number.isFinite(numeric) ? new Date(numeric) : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function normalizeSubscriptionData(data: IyzicoSubscriptionResultData): IyzicoSubscriptionDetails | null {
  if (!data.referenceCode || !data.customerReferenceCode || !data.pricingPlanReferenceCode || !data.subscriptionStatus) {
    return null;
  }
  const startDate = dateFromIyzico(data.startDate);
  if (!startDate) return null;

  const orders = Array.isArray(data.orders)
    ? data.orders.flatMap((rawOrder): IyzicoSubscriptionOrderDetails[] => {
      const referenceCode = typeof rawOrder.referenceCode === 'string' ? rawOrder.referenceCode : '';
      const startPeriod = dateFromIyzico(rawOrder.startPeriod);
      const endPeriod = dateFromIyzico(rawOrder.endPeriod);
      if (!referenceCode || !startPeriod || !endPeriod) return [];
      return [{
        referenceCode,
        price: Number(rawOrder.price ?? 0),
        currencyCode: String(rawOrder.currencyCode ?? 'TRY').toUpperCase(),
        startPeriod,
        endPeriod,
        orderStatus: String(rawOrder.orderStatus ?? ''),
        paymentAttempts: Array.isArray(rawOrder.paymentAttempts)
          ? rawOrder.paymentAttempts as IyzicoPaymentAttempt[]
          : [],
      }];
    })
    : [];

  return {
    referenceCode: data.referenceCode,
    customerReferenceCode: data.customerReferenceCode,
    pricingPlanReferenceCode: data.pricingPlanReferenceCode,
    subscriptionStatus: data.subscriptionStatus,
    startDate,
    endDate: dateFromIyzico(data.endDate),
    orders,
    raw: data,
  };
}

function subscriptionDataFromResult(result: IyzicoRetrieveResult): IyzicoSubscriptionDetails | null {
  const direct = result.data ? normalizeSubscriptionData(result.data) : null;
  if (direct) return direct;

  const items = (result.data as { items?: IyzicoSubscriptionResultData[] } | undefined)?.items;
  if (!Array.isArray(items)) return null;
  for (const item of items) {
    const normalized = normalizeSubscriptionData(item);
    if (normalized) return normalized;
  }
  return null;
}

const PLAN_CONFIG: Record<string, { label: string; interval: 'DAILY' | 'MONTHLY' | 'YEARLY'; count: number }> = {
  TEST_DAILY: { label: 'Gunluk Test', interval: 'DAILY', count: 1 },
  MONTHLY: { label: 'Aylik', interval: 'MONTHLY', count: 1 },
  QUARTERLY: { label: '3 Aylik', interval: 'MONTHLY', count: 3 },
  BIANNUAL: { label: '6 Aylik', interval: 'MONTHLY', count: 6 },
  ANNUAL: { label: 'Yillik', interval: 'YEARLY', count: 1 },
};

export class IyzicoPaymentProvider implements PaymentProvider {
  private readonly config: IyzicoConfig;
  private readonly client: IyzicoClientAdapter;
  private productReferencePromise?: Promise<string>;
  private readonly pricingPlanPromises = new Map<string, Promise<string>>();

  constructor(input?: { config?: IyzicoConfig; client?: IyzicoClientAdapter }) {
    this.config = input?.config ?? getIyzicoConfig();
    this.client = input?.client ?? sdkClient(this.config);
  }

  private async ensureProductReference(): Promise<string> {
    if (!this.productReferencePromise) {
      this.productReferencePromise = this.findOrCreateProduct().catch((error) => {
        this.productReferencePromise = undefined;
        throw error;
      });
    }
    return this.productReferencePromise;
  }

  private async findOrCreateProduct(): Promise<string> {
    const list = requireSuccess(
      await this.client.listProducts({ locale: 'tr', page: 1, count: 100 }),
      'iyzico abonelik urunleri alinamadi',
    );
    const existing = list.data?.items?.find((product) =>
      product.name === this.config.subscriptionProductName && product.status !== 'DELETED');
    if (existing?.referenceCode) return existing.referenceCode;

    const created = await this.client.createProduct({
      locale: 'tr',
      name: this.config.subscriptionProductName,
      description: 'Randvy isletme abonelikleri',
    });
    if (created.status === 'success' && created.data?.referenceCode) return created.data.referenceCode;

    // Es zamanli iki istek ayni unique urunu yaratmaya calismis olabilir.
    const relisted = requireSuccess(
      await this.client.listProducts({ locale: 'tr', page: 1, count: 100 }),
      'iyzico abonelik urunu olusturulamadi',
    );
    const raced = relisted.data?.items?.find((product) => product.name === this.config.subscriptionProductName);
    if (raced?.referenceCode) return raced.referenceCode;
    throw new AppError(created.errorMessage ?? 'iyzico abonelik urunu olusturulamadi', 502, ErrorCodes.BAD_REQUEST);
  }

  private async ensurePricingPlan(plan: string, amountKurus: number): Promise<string> {
    const definition = PLAN_CONFIG[plan];
    if (!definition) throw new AppError('iyzico abonelik plani gecersiz', 422, ErrorCodes.VALIDATION_ERROR);
    const cacheKey = `${plan}:${amountKurus}`;
    const cached = this.pricingPlanPromises.get(cacheKey);
    if (cached) return cached;

    const promise = this.findOrCreatePricingPlan(plan, amountKurus, definition).catch((error) => {
      this.pricingPlanPromises.delete(cacheKey);
      throw error;
    });
    this.pricingPlanPromises.set(cacheKey, promise);
    return promise;
  }

  private async findOrCreatePricingPlan(
    plan: string,
    amountKurus: number,
    definition: { label: string; interval: 'DAILY' | 'MONTHLY' | 'YEARLY'; count: number },
  ): Promise<string> {
    const productReferenceCode = await this.ensureProductReference();
    const planName = `Randvy ${definition.label} ${amountKurus}`;
    const isMatch = (candidate: IyzicoPricingPlan) =>
      candidate.name === planName
      && Math.round(Number(candidate.price) * 100) === amountKurus
      && candidate.currencyCode === 'TRY'
      && candidate.paymentInterval === definition.interval
      && Number(candidate.paymentIntervalCount ?? 1) === definition.count
      && candidate.status !== 'DELETED';

    const list = requireSuccess(
      await this.client.listPricingPlans({
        locale: 'tr', productReferenceCode, page: 1, count: 100,
      }),
      'iyzico abonelik planlari alinamadi',
    );
    const existing = list.data?.items?.find(isMatch);
    if (existing?.referenceCode) return existing.referenceCode;

    const created = await this.client.createPricingPlan({
      locale: 'tr',
      conversationId: `plan-${plan.toLowerCase()}-${amountKurus}`,
      productReferenceCode,
      name: planName,
      price: Number(priceString(amountKurus)),
      currencyCode: 'TRY',
      paymentInterval: definition.interval,
      paymentIntervalCount: definition.count,
      trialPeriodDays: 0,
      planPaymentType: 'RECURRING',
    });
    if (created.status === 'success' && created.data?.referenceCode) return created.data.referenceCode;

    const relisted = requireSuccess(
      await this.client.listPricingPlans({
        locale: 'tr', productReferenceCode, page: 1, count: 100,
      }),
      'iyzico abonelik plani olusturulamadi',
    );
    const raced = relisted.data?.items?.find(isMatch);
    if (raced?.referenceCode) return raced.referenceCode;
    throw new AppError(created.errorMessage ?? 'iyzico abonelik plani olusturulamadi', 502, ErrorCodes.BAD_REQUEST);
  }

  async createCheckout(params: CheckoutParams): Promise<CheckoutResult> {
    if (!params.orderId || !params.customerEmail || !params.customerFirstName || !params.customerLastName) {
      throw new AppError('iyzico alici bilgileri eksik', 422, ErrorCodes.VALIDATION_ERROR);
    }
    if (!params.billingAddress || !params.customerIp) {
      throw new AppError('iyzico fatura adresi eksik', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const pricingPlanReferenceCode = await this.ensurePricingPlan(params.plan, params.amountKurus);
    const productReferenceCode = await this.ensureProductReference();
    const fullName = `${params.customerFirstName} ${params.customerLastName}`.trim();
    const identityNumber = params.customerIdentityNumber?.trim() || this.config.buyerIdentityNumber;
    if (!/^\d{10,11}$/.test(identityNumber)) {
      throw new AppError('iyzico alici kimlik veya vergi numarasi gecersiz', 422, ErrorCodes.VALIDATION_ERROR);
    }
    const address = params.billingAddress;
    const iyzicoAddress = {
      contactName: fullName,
      city: address.city,
      country: address.country,
      address: address.address,
      ...(address.zipCode ? { zipCode: address.zipCode } : {}),
    };

    const result = await this.client.initializeSubscription({
      locale: 'tr',
      conversationId: params.orderId,
      callbackUrl: params.successUrl,
      pricingPlanReferenceCode,
      subscriptionInitialStatus: 'ACTIVE',
      customer: {
        name: params.customerFirstName,
        surname: params.customerLastName,
        gsmNumber: normalizePhone(params.customerPhone),
        email: params.customerEmail,
        identityNumber,
        billingAddress: iyzicoAddress,
        shippingAddress: iyzicoAddress,
      },
    });

    if (result.status !== 'success' || !result.token || !result.checkoutFormContent) {
      console.warn('[iyzico-subscription] checkout formu olusturulamadi', {
        orderId: params.orderId,
        status: result.status,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
      });
      throw new AppError(result.errorMessage ?? 'iyzico abonelik formu olusturulamadi', 502, ErrorCodes.BAD_REQUEST);
    }

    return {
      checkoutContent: result.checkoutFormContent,
      externalId: result.token,
      expiresAt: new Date(Date.now() + Number(result.tokenExpireTime ?? 1800) * 1000),
      metadata: { pricingPlanReferenceCode, productReferenceCode },
    };
  }

  async verifyCheckout(token: string, context?: {
    orderId?: string;
    expectedAmountKurus?: number;
    expectedCurrency?: string;
  }): Promise<VerifyResult> {
    const result = await this.client.retrieveSubscriptionCheckout({ checkoutFormToken: token });
    if (result.status !== 'success') {
      return {
        status: 'failed', externalId: token, amountPaidKurus: 0, currency: 'TRY', providerPayload: result,
      };
    }

    const checkoutSubscription = subscriptionDataFromResult(result);
    if (!checkoutSubscription || checkoutSubscription.subscriptionStatus !== 'ACTIVE') {
      return {
        status: checkoutSubscription?.subscriptionStatus === 'UNPAID' ? 'failed' : 'pending',
        externalId: checkoutSubscription?.referenceCode ?? token,
        amountPaidKurus: 0,
        currency: 'TRY',
        providerPayload: result,
      };
    }

    const detail = await this.getSubscriptionDetails(checkoutSubscription.referenceCode);
    const successfulOrder = detail.orders.find((order) =>
      order.orderStatus === 'SUCCESS'
      && (!context?.orderId || order.paymentAttempts.some((attempt) => attempt.conversationId === context.orderId)));

    if (!successfulOrder) {
      return {
        status: 'pending',
        externalId: detail.referenceCode,
        amountPaidKurus: 0,
        currency: 'TRY',
        providerPayload: { checkout: result, subscription: detail.raw },
      };
    }

    const amountPaidKurus = Math.round(successfulOrder.price * 100);
    const currency = successfulOrder.currencyCode;
    const amountMismatch = typeof context?.expectedAmountKurus === 'number'
      && amountPaidKurus !== context.expectedAmountKurus;
    const currencyMismatch = Boolean(context?.expectedCurrency)
      && currency !== context!.expectedCurrency!.toUpperCase();

    // Tahsilat yapilmis ama tutar/para birimi plan ile uyusmuyor. Burada hata
    // firlatirsak deneme PENDING'de kalir: abonelik acilmaz, uzerine kullanici
    // findPendingForBusiness yuzunden yeni odeme de baslatamaz. Bunun yerine
    // 'failed' donup denemenin kapanmasini sagliyoruz; mutabakat icin loglariz.
    if (amountMismatch || currencyMismatch) {
      console.error('[iyzico-subscription] tahsilat plan tutariyla uyusmuyor', {
        orderId: context?.orderId,
        subscriptionReferenceCode: detail.referenceCode,
        orderReferenceCode: successfulOrder.referenceCode,
        expectedAmountKurus: context?.expectedAmountKurus,
        amountPaidKurus,
        expectedCurrency: context?.expectedCurrency,
        currency,
      });
      return {
        status: 'failed',
        externalId: successfulOrder.referenceCode,
        amountPaidKurus,
        currency,
        providerPayload: { checkout: result, subscription: detail.raw },
      };
    }

    const subscriptionData: ProviderSubscriptionData = {
      subscriptionReferenceCode: detail.referenceCode,
      customerReferenceCode: detail.customerReferenceCode,
      pricingPlanReferenceCode: detail.pricingPlanReferenceCode,
      providerStatus: detail.subscriptionStatus,
      startDate: detail.startDate,
      currentPeriodStart: successfulOrder.startPeriod,
      currentPeriodEnd: successfulOrder.endPeriod,
      orderReferenceCode: successfulOrder.referenceCode,
    };

    return {
      status: 'paid',
      externalId: successfulOrder.referenceCode,
      amountPaidKurus,
      currency,
      mode: 'subscription',
      subscriptionId: detail.referenceCode,
      customerId: detail.customerReferenceCode,
      subscriptionData,
      metadata: {
        conversationId: context?.orderId ?? '',
        token,
        pricingPlanReferenceCode: detail.pricingPlanReferenceCode,
      },
      providerPayload: { checkout: result, subscription: detail.raw },
    };
  }

  async getSubscriptionDetails(subscriptionReferenceCode: string): Promise<IyzicoSubscriptionDetails> {
    const result = requireSuccess(
      await this.client.retrieveSubscription({ subscriptionReferenceCode }),
      'iyzico abonelik bilgisi alinamadi',
    );
    const detail = subscriptionDataFromResult(result);
    if (!detail || detail.referenceCode !== subscriptionReferenceCode) {
      throw new AppError('iyzico abonelik bilgisi gecersiz', 502, ErrorCodes.BAD_REQUEST);
    }
    return detail;
  }

  async cancelSubscription(subscriptionReferenceCode: string): Promise<void> {
    requireSuccess(
      await this.client.cancelSubscription({ subscriptionReferenceCode }),
      'iyzico aboneligi iptal edilemedi',
    );
  }

  async retrySubscriptionPayment(orderReferenceCode: string): Promise<void> {
    requireSuccess(
      await this.client.retrySubscriptionPayment({
        locale: 'tr', referenceCode: orderReferenceCode,
      }),
      'iyzico odemesi tekrar denenemedi',
    );
  }
}
