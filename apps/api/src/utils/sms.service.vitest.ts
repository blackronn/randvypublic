import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ConsoleSmsProvider,
  NetGsmProvider,
  businessOwnerCredentialsSMS,
  sendSMS,
  sendSMSOrThrow,
} from './sms.service.js';

describe('businessOwnerCredentialsSMS', () => {
  it('includes the temporary password and first-login instruction', () => {
    const message = businessOwnerCredentialsSMS('TempPass42');
    expect(message).toContain('TempPass42');
    expect(message).toContain('Ilk giriste');
  });
});

describe('strict SMS delivery', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rejects when sendSMSOrThrow uses a failing provider', async () => {
    const provider = {
      sendSMS: vi.fn().mockRejectedValue(new Error('provider down')),
    };

    await expect(
      sendSMSOrThrow('905551112233', 'message', provider),
    ).rejects.toThrow('provider down');
  });

  it('swallows provider failures in legacy sendSMS', async () => {
    const provider = {
      sendSMS: vi.fn().mockRejectedValue(new Error('provider down')),
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(sendSMS('905551112233', 'message', provider)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });

  it('does not print credential message contents in the console provider', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await new ConsoleSmsProvider().sendSMS(
      '905551112233',
      businessOwnerCredentialsSMS('TempPass42'),
    );

    expect(JSON.stringify(log.mock.calls)).not.toContain('TempPass42');
  });

  it('fails closed for the placeholder NetGSM provider', async () => {
    await expect(
      new NetGsmProvider().sendSMS('905551112233', businessOwnerCredentialsSMS('TempPass42')),
    ).rejects.toThrow('NetGSM SMS provider is not implemented');
  });
});
