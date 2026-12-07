import { create } from 'zustand';
import type { PlanPayload } from '../geometry/plan';

interface PlanStore {
  plan: PlanPayload | null;
  building: boolean;
  setPlan: (plan: PlanPayload) => void;
  setBuilding: (building: boolean) => void;
}

export const usePlanStore = create<PlanStore>()((set) => ({
  plan: null,
  building: false,
  setPlan: (plan) => set({ plan, building: false }),
  setBuilding: (building) => set({ building }),
}));
