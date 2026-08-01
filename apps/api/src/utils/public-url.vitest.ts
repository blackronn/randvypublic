import { afterEach, describe, expect, it } from 'vitest';
import { getTrustedApiBaseUrl, getTrustedWebBaseUrl } from './public-url.js';

describe('trusted public URLs', () => {
  const originalApiUrl = process.env.API_URL;
  const originalAppUrl = process.env.APP_URL;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalRailwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN;

  afterEach(() => {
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
    process.env.NODE_ENV = 'development';
    expect(getTrustedApiBaseUrl()).toBe('http://localhost:4000');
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
