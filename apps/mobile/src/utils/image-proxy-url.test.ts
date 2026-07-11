import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyRandvyR2Image } from './image-proxy-url';

test('rewrites Randvy R2 images to an absolute website proxy URL', () => {
  assert.equal(
    proxyRandvyR2Image('https://pub-840686c5749c4f27bc453384ff3aeebb.r2.dev/uploads/gallery photo.jpg'),
    'https://randvy.com/api/media/uploads/gallery%20photo.jpg',
  );
});

test('preserves images hosted outside Randvy R2', () => {
  assert.equal(
    proxyRandvyR2Image('https://images.example.com/photo.jpg'),
    'https://images.example.com/photo.jpg',
  );
});
