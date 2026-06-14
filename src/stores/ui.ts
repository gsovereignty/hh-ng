// src/stores/ui.ts
// Zustand v5 store for UI state.
// Tracks the currently active channel (for navigation and real-time feed updates).
// Source: RESEARCH.md Architecture Map + PATTERNS.md
import { create } from 'zustand';

interface UIState {
  activeChannelId: number | null;
  setActiveChannelId: (id: number | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activeChannelId: null,
  setActiveChannelId: (id) => set({ activeChannelId: id }),
}));
