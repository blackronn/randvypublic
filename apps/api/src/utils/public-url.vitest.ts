import { afterEach, describe, expect, it } from 'vitest';
import { getTrustedApiBaseUrl, getTrustedWebBaseUrl } from './public-url.js';

describe('trusted public URLs', () => {
  const originalApiUrl = process.env.API_URL;
  const originalAppUrl = process.env.APP_URL;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalRailwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
  const originalRailwayProject = process.env.RAILWAY_PROJECT_ID;

  afterEach(() => {
    if (originalRailwayProject === undefined) delete process.env.RAILWAY_PROJECT_ID;
    else process.env.RAILWAY_PROJECT_ID = originalRailwayProject;
    if (originalApiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = originalApiUrl;
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalRailwayDomain === undefined) delete process.env.RAILWAY_PUBLIC_DOMAIN;
    else process.env.RAILWAY_PUBLIC_DOMAIN = originalRailwayDomain;
  });

  it('never derives the API callback origin from an HTTP Host header', () => {
    delete process.env.API_URL;
    delete process.env.RAILWAY_PUBLIC_DOMAIN;
    delete process.env.RAILWAY_PROJECT_ID;
    process.env.NODE_ENV = 'development';
    expect(getTrustedApiBaseUrl()).toBe('http://localhost:4000');
  });

  // 2026-08-22 canli olayi: Railway'de NODE_ENV=development kalmis, API_URL
  // yoktu; iyzico checkout http://localhost:4000'e yonlendirdi. Railway'de
  // kosan surec NODE_ENV ne derse desin localhost URETEMEZ.
  describe('running on Railway with a wrong NODE_ENV', () => {
    it('uses the injected Railway domain instead of localhost', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.API_URL;
      process.env.RAILWAY_PROJECT_ID = 'prj_test';
      process.env.RAILWAY_PUBLIC_DOMAIN = 'randvyapi-production.up.railway.app';
      expect(getTrustedApiBaseUrl()).toBe('https://randvyapi-production.up.railway.app');
    });

    it('falls back to the known production API when the domain variable is missing', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.API_URL;
      delete process.env.RAILWAY_PUBLIC_DOMAIN;
      process.env.RAILWAY_PROJECT_ID = 'prj_test';
      const url = getTrustedApiBaseUrl();
      expect(url.startsWith('https://')).toBe(true);
      expect(url).not.toContain('localhost');
    });

    it('ignores a stale localhost API_URL', () => {
      process.env.NODE_ENV = 'development';
      process.env.API_URL = 'http://localhost:4000';
      process.env.RAILWAY_PROJECT_ID = 'prj_test';
      process.env.RAILWAY_PUBLIC_DOMAIN = 'randvyapi-production.up.railway.app';
      expect(getTrustedApiBaseUrl()).toBe('https://randvyapi-production.up.railway.app');
    });

    it('still refuses a plain-http explicit API_URL on Railway', () => {
      process.env.NODE_ENV = 'development';
      process.env.API_URL = 'http://api.example.com';
      process.env.RAILWAY_PROJECT_ID = 'prj_test';
      expect(() => getTrustedApiBaseUrl()).toThrow('API_URL ayari gecersiz');
    });
  });

  it('requires an explicit HTTPS API URL in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.API_URL;
    expect(() => getTrustedApiBaseUrl()).toThrow('API_URL ayari eksik');
    process.env.API_URL = 'http://api.example.com';
    expect(() => getTrustedApiBaseUrl()).toThrow('API_URL ayari gecersiz');
  });

  it('accepts a clean HTTPS API origin and strips trailing slashes', () => {
    process.env.NODE_ENV = 'production';
    process.env.API_URL = 'https://api.randvy.com/';
    expect(getTrustedApiBaseUrl()).toBe('https://api.randvy.com');
  });

  it('uses Railway public domain instead of a localhost API_URL on Railway', () => {
    process.env.NODE_ENV = 'production';
    process.env.API_URL = 'http://localhost:4000';
    process.env.RAILWAY_PUBLIC_DOMAIN = 'randvyapi-production.up.railway.app';
    expect(getTrustedApiBaseUrl()).toBe('https://randvyapi-production.up.railway.app');
  });

  it('rejects unsafe schemes in links sent by email', () => {
    process.env.APP_URL = 'javascript:alert(1)';
    expect(() => getTrustedWebBaseUrl()).toThrow('APP_URL ayari gecersiz');
  });
});
