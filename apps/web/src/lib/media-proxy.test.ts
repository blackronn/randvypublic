import { describe, expect, it } from 'vitest';
import { getR2ObjectUrl } from './media-proxy';

describe('getR2ObjectUrl', () => {
  it('builds an R2 URL for an uploaded business image', () => {
    expect(getR2ObjectUrl(['uploads', 'gallery photo.jpg'])).toBe(
      'https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev/uploads/gallery%20photo.jpg',
    );
  });

  it('allows category images', () => {
    expect(getR2ObjectUrl(['categories', 'kuafor.jpg'])).toContain('/categories/kuafor.jpg');
  });

  it.each([
    { path: [] },
    { path: ['private', 'secret.jpg'] },
    { path: ['uploads', '..', 'secret.jpg'] },
    { path: ['uploads', ''] },
  ])('rejects unsafe or unsupported paths: $path', ({ path }) => {
    expect(getR2ObjectUrl(path)).toBeNull();
  });
});
