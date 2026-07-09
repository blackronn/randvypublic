import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryImage } from './category-images';

test('category images use the same-origin proxy', () => {
  assert.equal(categoryImage('kuafor'), '/api/category-images/kuafor');
});

test('unknown categories do not produce an image URL', () => {
  assert.equal(categoryImage('bilinmeyen'), undefined);
});
