import { describe, expect, it } from 'vitest';
import { categoryImage } from './category-images';

describe('categoryImage', () => {
  it('uses the same-origin proxy for fallback category images', () => {
    expect(categoryImage('kuafor')).toBe('/api/category-images/kuafor?v=20260719');
  });

  it('prefers the admin category image URL over the fallback proxy', () => {
    expect(categoryImage('kuafor', 'https://cdn.example.com/admin-kuafor.jpg')).toBe('https://cdn.example.com/admin-kuafor.jpg');
  });

  it('falls back to the proxy when the admin category image URL is blank', () => {
    expect(categoryImage('kuafor', '  ')).toBe('/api/category-images/kuafor?v=20260719');
  });

  it('does not produce an image URL for unknown categories', () => {
    expect(categoryImage('bilinmeyen')).toBeUndefined();
  });
});
