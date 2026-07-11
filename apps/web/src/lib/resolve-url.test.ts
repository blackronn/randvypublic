import { describe, expect, it } from 'vitest';
import { resolveImageUrl } from './resolve-url';

describe('resolveImageUrl', () => {
  it('rewrites Randvy R2 images through the same-origin media proxy', () => {
    expect(
      resolveImageUrl('https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev/uploads/gallery photo.jpg'),
    ).toBe('/api/media/uploads/gallery%20photo.jpg');
  });

  it('preserves external absolute image URLs', () => {
    expect(resolveImageUrl('https://images.example.com/photo.jpg')).toBe('https://images.example.com/photo.jpg');
  });

  it('continues resolving API-relative image paths', () => {
    expect(resolveImageUrl('/uploads/photo.jpg')).toContain('/uploads/photo.jpg');
  });
});
