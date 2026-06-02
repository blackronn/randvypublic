'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BusinessService, BusinessStaff } from '@/types';

interface BookingState {
  businessId: string | null;
  businessSlug: string | null;
  businessName: string | null;
  service: BusinessService | null;
  staff: BusinessStaff | null;
  date: string | null;        // YYYY-MM-DD
  startTime: string | null;   // ISO datetime
  notes: string;
  set: (patch: Partial<Omit<BookingState, 'set' | 'reset' | 'startBooking'>>) => void;
  startBooking: (b: { businessId: string; businessSlug: string; businessName: string; service?: BusinessService }) => void;
  reset: () => void;
}

const initial = {
  businessId: null,
  businessSlug: null,
  businessName: null,
  service: null,
  staff: null,
  date: null,
  startTime: null,
  notes: '',
};

export const useBookingStore = create<BookingState>()(
  persist(
    (set) => ({
      ...initial,
      set: (patch) => set(patch),
      startBooking: ({ businessId, businessSlug, businessName, service }) =>
        set({ ...initial, businessId, businessSlug, businessName, service: service ?? null }),
      reset: () => set(initial),
    }),
    { name: 'appointly-booking' },
  ),
);
