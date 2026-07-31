import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import type { BusinessListItem, BusinessDetail, BusinessReview, TimeSlot, ServiceCategory } from '@/types';

export interface ListParams {
  category?: string;
  city?: string;
  district?: string;
  search?: string;
  lat?: number;
  lng?: number;
  radius?: number;
  page?: number;
  limit?: number;
  date?: string;
  time?: string;
}

export function useBusinesses(params: ListParams) {
  return useQuery({
    queryKey: ['businesses', params],
    queryFn: () =>
      api.get<{ data: { items: BusinessListItem[]; total: number; page: number; limit: number } }>(
        '/api/businesses',
        { params },
      ).then(unwrap),
  });
}

export function useBusiness(slug: string) {
  return useQuery({
    queryKey: ['business', slug],
    queryFn: () =>
      api.get<{ data: BusinessDetail }>(`/api/businesses/${slug}`).then(unwrap),
    enabled: !!slug,
  });
}

export function useBusinessReviews(businessId: string) {
  return useQuery({
    queryKey: ['business-reviews', businessId],
    queryFn: () =>
      api
        .get<{ data: { items: BusinessReview[]; total: number; ratingAvg: number; ratingCounts?: Record<string, number> } }>(
          `/api/businesses/${businessId}/reviews`,
        )
        .then(unwrap),
    enabled: !!businessId,
  });
}

export function useAvailability(args: {
  businessId?: string;
  staffId?: string;
  serviceId?: string;
  serviceIds?: string[];
  date?: string;
}) {
  const { businessId, staffId, serviceId, serviceIds, date } = args;
  return useQuery({
    queryKey: ['availability', args],
    queryFn: () =>
      api
        .get<{ data: TimeSlot[] }>(`/api/businesses/${businessId}/availability`, {
          params: { staffId, serviceId, serviceIds, date },
        })
        .then(unwrap),
    enabled: !!businessId && !!staffId && !!serviceId && !!date,
  });
}

export function useServiceCategories() {
  return useQuery({
    queryKey: ['service-categories'],
    queryFn: () =>
      api.get<{ data: ServiceCategory[] }>('/api/categories').then(unwrap),
    staleTime: 60_000,
  });
}
