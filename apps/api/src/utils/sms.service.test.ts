import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ConsoleSmsProvider,
  businessOwnerCredentialsSMS,
  sendWithProviderOrThrow,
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

  it('rejects when the provider rejects', async () => {
    const provider = {
      sendSMS: vi.fn().mockRejectedValue(new Error('provider down')),
    };

    await expect(
      sendWithProviderOrThrow(provider, '905551112233', 'message'),
    ).rejects.toThrow('provider down');
  });

  it('does not print credential message contents in the console provider', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await new ConsoleSmsProvider().sendSMS(
      '905551112233',
      businessOwnerCredentialsSMS('TempPass42'),
    );

    expect(JSON.stringify(log.mock.calls)).not.toContain('TempPass42');
  });
});
