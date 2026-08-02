import { describe, expect, it } from 'vitest';
import { isNonIndexableBusinessSlug } from './seo';

describe('isNonIndexableBusinessSlug', () => {
  it.each([
    'mock-kuafor',
    'appstore-moda-hair-studio',
    'test-kuafor-salonu',
    'isletme-3-test',
  ])('keeps %s out of search indexing', (slug) => {
    expect(isNonIndexableBusinessSlug(slug)).toBe(true);
  });

  it.each([
    'kadir-pekcan-gent-s-club',
    'berber-alper-erkek-kuaforu',
    'testere-kuafor',
  ])('allows the real profile %s to be indexed', (slug) => {
    expect(isNonIndexableBusinessSlug(slug)).toBe(false);
  });
});
