import { create } from 'zustand';

export type BlockingUpdate = {
  kind: 'update' | 'maintenance';
  title: string;
  message: string;
  storeUrl: string | null;
  minimumVersion?: string;
};

interface AppUpdateState {
  blocking: BlockingUpdate | null;
  setBlocking: (blocking: BlockingUpdate) => void;
  clearBlocking: () => void;
}

export const useAppUpdateStore = create<AppUpdateState>((set) => ({
  blocking: null,
  setBlocking: (blocking) => set({ blocking }),
  clearBlocking: () => set({ blocking: null }),
}));
