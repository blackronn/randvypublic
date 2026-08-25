import { create } from 'zustand';

export interface BookingService {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  /** "Fiyat belirtmek istemiyorum": müşteri yüzeylerinde fiyat gösterilmez. */
  isPriceHidden?: boolean;
  originalPrice?: number | null;
  originalMaxPrice?: number | null;
  campaign?: {
    id: string;
    name: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
  } | null;
  currency: string;
}

export interface BookingStaff {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
}

export interface BookingTimeSlot {
  startTime: string;
  endTime: string;
}

interface BookingState {
  businessId: string | null;
  businessSlug: string | null;
  businessName: string | null;
  service: BookingService | null;
  staff: BookingStaff | null; // null represents "Fark etmez" (Any Staff)
  date: string | null; // YYYY-MM-DD
  timeSlot: BookingTimeSlot | null;
  notes: string;
  step: number;

  setBusiness: (id: string, slug: string, name: string) => void;
  setService: (service: BookingService | null) => void;
  setStaff: (staff: BookingStaff | null) => void;
  setDate: (date: string | null) => void;
  setTimeSlot: (timeSlot: BookingTimeSlot | null) => void;
  setNotes: (notes: string) => void;
  setStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  resetBooking: () => void;
}

export const useBookingStore = create<BookingState>((set) => ({
  businessId: null,
  businessSlug: null,
  businessName: null,
  service: null,
  staff: null,
  date: null,
  timeSlot: null,
  notes: '',
  step: 1,

  setBusiness: (id, slug, name) =>
    set({
      businessId: id,
      businessSlug: slug,
      businessName: name,
      service: null,
      staff: null,
      date: null,
      timeSlot: null,
      notes: '',
      step: 1,
    }),

  setService: (service) => set({ service, staff: null, date: null, timeSlot: null }),
  setStaff: (staff) => set({ staff, date: null, timeSlot: null }),
  setDate: (date) => set({ date, timeSlot: null }),
  setTimeSlot: (timeSlot) => set({ timeSlot }),
  setNotes: (notes) => set({ notes }),
  setStep: (step) => set({ step }),
  nextStep: () => set((state) => ({ step: state.step + 1 })),
  prevStep: () => set((state) => ({ step: Math.max(1, state.step - 1) })),
  resetBooking: () =>
    set({
      businessId: null,
      businessSlug: null,
      businessName: null,
      service: null,
      staff: null,
      date: null,
      timeSlot: null,
      notes: '',
      step: 1,
    }),
}));
