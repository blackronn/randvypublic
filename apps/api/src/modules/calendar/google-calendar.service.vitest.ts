import { afterEach, describe, expect, it } from 'vitest';
import { isAllowedGoogleCalendarReturnUrl } from './google-calendar.service.js';

describe('Google Calendar return URL allowlist', () => {
  const previous = process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES;
  const previousNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (previous === undefined) delete process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES;
    else process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES = previous;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  });

  it('allows app schemes and exact localhost hosts', () => {
    expect(isAllowedGoogleCalendarReturnUrl('randvy://business-panel?tab=calendar')).toBe(true);
    expect(isAllowedGoogleCalendarReturnUrl('http://localhost:3001/business-panel')).toBe(true);
  });

  it('rejects prefix-confusion hosts', () => {
    expect(isAllowedGoogleCalendarReturnUrl('http://localhost.evil.example/callback')).toBe(false);
    process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES = 'https://randvy.com';
    expect(isAllowedGoogleCalendarReturnUrl('https://randvy.com.evil.example/callback')).toBe(false);
  });

  it('allows configured host paths only on the same origin', () => {
    process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES = 'https://randvy.com/business-panel';
    expect(isAllowedGoogleCalendarReturnUrl('https://randvy.com/business-panel/calendar')).toBe(true);
    expect(isAllowedGoogleCalendarReturnUrl('https://randvy.com/account')).toBe(false);
  });

  it('allows the web panel without extra configuration', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.GOOGLE_CALENDAR_RETURN_URL_PREFIXES;
    // APP_URL varsayilani https://randvy.com — panel yolu acik, digerleri kapali.
    expect(isAllowedGoogleCalendarReturnUrl('https://randvy.com/business-panel/integrations')).toBe(true);
    expect(isAllowedGoogleCalendarReturnUrl('https://randvy.com/account')).toBe(false);
  });

  it('disables Expo and localhost callbacks in production', () => {
    process.env.NODE_ENV = 'production';
    expect(isAllowedGoogleCalendarReturnUrl('exp://192.168.1.5:8081/business-panel')).toBe(false);
    expect(isAllowedGoogleCalendarReturnUrl('http://localhost:3001/business-panel')).toBe(false);
    expect(isAllowedGoogleCalendarReturnUrl('randvy://business-panel')).toBe(true);
  });
});
