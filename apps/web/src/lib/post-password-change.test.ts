import { describe, expect, it } from 'vitest';
import { passwordChangeDestination } from './post-password-change';

describe('passwordChangeDestination', () => {
  it.each(['BUSINESS_OWNER', 'STAFF'] as const)(
    'routes %s to the business panel',
    (role) => expect(passwordChangeDestination(role)).toBe('/business-panel'),
  );

  it('routes customers to their account', () => {
    expect(passwordChangeDestination('CUSTOMER')).toBe('/account/appointments');
  });
});
