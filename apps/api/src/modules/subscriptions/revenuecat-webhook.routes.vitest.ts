import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  subscriptionFindUnique: vi.fn(),
  subscriptionCreate: vi.fn(),
  subscriptionUpdate: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentCreate: vi.fn(),
  businessUpdate: vi.fn(),
}));

vi.mock('@appointly/database', () => ({
  prisma: {
    subscription: {
      findUnique: mocks.subscriptionFindUnique,
      create: mocks.subscriptionCreate,
      update: mocks.subscriptionUpdate,
    },
    payment: { findUnique: mocks.paymentFindUnique, create: mocks.paymentCreate },
    business: { update: mocks.businessUpdate },
  },
}));

import { revenueCatWebhookRouter } from './revenuecat-webhook.routes.js';

const originalEnv = { ...process.env };
const businessId = '1099b9bf-7580-48f0-973c-b718019f9760';
let server: Server;
let endpoint: string;

function event(environment?: string) {
  return {
    event: {
      type: 'INITIAL_PURCHASE',
      id: 'event-1',
      app_user_id: businessId,
      product_id: 'com.randvy.business.monthly',
      purchased_at_ms: Date.parse('2026-08-01T00:00:00.000Z'),
      expiration_at_ms: Date.parse('2099-09-01T00:00:00.000Z'),
      store: 'APP_STORE',
      environment,
      transaction_id: 'transaction-1',
    },
  };
}

async function sendWebhook(payload: unknown) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { authorization: 'webhook-secret', 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/revenuecat', revenueCatWebhookRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as AddressInfo;
  endpoint = `http://127.0.0.1:${address.port}/revenuecat`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

describe('RevenueCat webhook environment isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.REVENUECAT_WEBHOOK_SECRET = 'webhook-secret';
    mocks.subscriptionFindUnique.mockResolvedValue(null);
    mocks.subscriptionCreate.mockResolvedValue({ id: 'subscription-1' });
    mocks.paymentFindUnique.mockResolvedValue(null);
    mocks.paymentCreate.mockResolvedValue({ id: 'payment-1' });
    mocks.businessUpdate.mockResolvedValue({ id: businessId });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it.each(['SANDBOX', undefined])(
    'ignores %s store events before database access in production',
    async (environment) => {
      process.env.NODE_ENV = 'production';

      await expect(sendWebhook(event(environment))).resolves.toEqual({
        status: 200,
        body: { received: true, ignored: 'non_production_environment' },
      });
      expect(mocks.subscriptionFindUnique).not.toHaveBeenCalled();
      expect(mocks.subscriptionCreate).not.toHaveBeenCalled();
      expect(mocks.businessUpdate).not.toHaveBeenCalled();
    },
  );

  it('processes explicitly production events in production', async () => {
    process.env.NODE_ENV = 'production';

    await expect(sendWebhook(event('PRODUCTION'))).resolves.toMatchObject({
      status: 200,
      body: { received: true },
    });
    expect(mocks.subscriptionCreate).toHaveBeenCalledOnce();
    expect(mocks.businessUpdate).toHaveBeenCalledWith({
      where: { id: businessId },
      data: { isActive: true },
    });
  });

  it('keeps sandbox events usable outside production', async () => {
    process.env.NODE_ENV = 'test';

    await expect(sendWebhook(event('SANDBOX'))).resolves.toMatchObject({
      status: 200,
      body: { received: true },
    });
    expect(mocks.subscriptionCreate).toHaveBeenCalledOnce();
    expect(mocks.businessUpdate).toHaveBeenCalledOnce();
  });
});
