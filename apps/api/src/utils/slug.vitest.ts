import { describe, expect, it } from 'vitest';
import { generateUniqueSlug } from './slug.js';

describe('generateUniqueSlug', () => {
  it('adds a numeric suffix when businesses have the same name', async () => {
    const existing = new Set(['test-kuafor-salonu', 'test-kuafor-salonu-2']);

    const slug = await generateUniqueSlug('Test Kuaför Salonu', async (candidate) => existing.has(candidate));

    expect(slug).toBe('test-kuafor-salonu-3');
  });
});
