import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBusinessSearchQuery, countActiveSearchFilters } from './search-policy';

test('builds a business query without dropping existing filters', () => {
  const query = buildBusinessSearchQuery({
    search: 'Saç Kesimi',
    city: 'İstanbul',
    district: 'Kadıköy',
    category: 'kuafor',
    date: '2026-07-13',
    time: '10:30',
    sortBy: 'proximity',
    coords: { latitude: 41.01, longitude: 29.02 },
  });

  assert.match(query, /search=Sa%C3%A7\+Kesimi/);
  assert.match(query, /city=%C4%B0stanbul/);
  assert.match(query, /district=Kad%C4%B1k%C3%B6y/);
  assert.match(query, /category=kuafor/);
  assert.match(query, /date=2026-07-13/);
  assert.match(query, /time=10%3A30/);
  assert.match(query, /lat=41.01/);
});

test('counts user-visible filter groups', () => {
  assert.equal(countActiveSearchFilters({
    city: 'İstanbul', district: 'Kadıköy', category: 'kuafor', date: '2026-07-13', time: '10:30', sortBy: 'reviews',
  }), 4);
});
