import { create } from 'zustand';

export interface PendingBusinessData {
  name: string;
  categoryId: string;
  phone: string;
  website?: string;
  description?: string;
  googlePlaceId?: string;
  address: {
    street: string;
    city: string;
    district?: string;
    postalCode?: string;
    latitude: number | null;
    longitude: number | null;
  };
}

interface PendingBusinessState {
  data: PendingBusinessData | null;
  setPending: (data: PendingBusinessData) => void;
  clearPending: () => void;
}

export const usePendingBusiness = create<PendingBusinessState>()((set) => ({
  data: null,
  setPending: (data) => set({ data }),
  clearPending: () => set({ data: null }),
}));
