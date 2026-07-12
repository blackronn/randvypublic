export type SearchSort = 'proximity' | 'rating' | 'reviews';

interface SearchQueryInput {
  search?: string;
  city?: string;
  district?: string;
  category?: string;
  date?: string;
  time?: string;
  sortBy: SearchSort;
  coords?: { latitude: number; longitude: number } | null;
}

export function buildBusinessSearchQuery(input: SearchQueryInput): string {
  const params = new URLSearchParams({ limit: '50' });
  if (input.search) params.set('search', input.search);
  if (input.city) params.set('city', input.city);
  if (input.district) params.set('district', input.district);
  if (input.category) params.set('category', input.category);
  if (input.date) params.set('date', input.date);
  if (input.time) params.set('time', input.time);
  if (input.coords && input.sortBy === 'proximity') {
    params.set('lat', String(input.coords.latitude));
    params.set('lng', String(input.coords.longitude));
    params.set('radius', '150');
  }
  return `/api/businesses?${params.toString()}`;
}

export function countActiveSearchFilters(input: {
  city?: string;
  district?: string;
  category?: string;
  date?: string;
  time?: string;
  sortBy: SearchSort;
}): number {
  return Number(Boolean(input.city || input.district))
    + Number(Boolean(input.category))
    + Number(Boolean(input.date || input.time))
    + Number(input.sortBy !== 'rating');
}
