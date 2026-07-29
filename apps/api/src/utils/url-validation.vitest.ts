import { afterEach, describe, expect, it } from 'vitest';
import { isAllowedStoredImageUrl } from './url-validation.js';

describe('stored image URL allowlist', () => {
  const oldR2 = process.env.R2_PUBLIC_URL;
  const oldApi = process.env.API_URL;
  const oldNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (oldR2 === undefined) delete process.env.R2_PUBLIC_URL;
    else process.env.R2_PUBLIC_URL = oldR2;
    if (oldApi === undefined) delete process.env.API_URL;
    else process.env.API_URL = oldApi;
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNodeEnv;
  });

  it('accepts only the configured upload storage path', () => {
    process.env.NODE_ENV = 'production';
    process.env.R2_PUBLIC_URL = 'https://media.randvy.com/assets';
    process.env.API_URL = 'https://api.randvy.com';

    expect(isAllowedStoredImageUrl('https://media.randvy.com/assets/uploads/avatar.jpg')).toBe(true);
    expect(isAllowedStoredImageUrl('https://api.randvy.com/uploads/avatar.jpg')).toBe(true);
    expect(isAllowedStoredImageUrl('https://media.randvy.com/other/tracker.gif')).toBe(false);
    expect(isAllowedStoredImageUrl('https://attacker.example/tracker.gif')).toBe(false);
  });

  it('permits localhost uploads only outside production', () => {
    delete process.env.API_URL;
    process.env.NODE_ENV = 'development';
    expect(isAllowedStoredImageUrl('http://localhost:4000/uploads/avatar.jpg')).toBe(true);
    process.env.NODE_ENV = 'production';
    expect(isAllowedStoredImageUrl('http://localhost:4000/uploads/avatar.jpg')).toBe(false);
  });

  it('rejects credentialed and query-bearing image URLs', () => {
    process.env.NODE_ENV = 'production';
    process.env.R2_PUBLIC_URL = 'https://media.randvy.com';
    expect(isAllowedStoredImageUrl('https://user:pass@media.randvy.com/uploads/a.jpg')).toBe(false);
    expect(isAllowedStoredImageUrl('https://media.randvy.com/uploads/a.jpg?redirect=x')).toBe(false);
  });
});
