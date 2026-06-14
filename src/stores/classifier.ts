// src/stores/classifier.ts
// Zustand v5 store for LLM classifier state.
// Tracks model download/init progress and classification queue state.
// Source: RESEARCH.md Architecture Map + PATTERNS.md
import { create } from 'zustand';

/**
 * Model lifecycle states:
 * - idle: no model download attempted yet (initial state)
 * - downloading: GGUF model file is being downloaded (TOPIC-04)
 * - initialising: llama.rn context is being created (initLlama running)
 * - ready: context is initialised and classification can proceed
 * - error: download or init failed; user may need to retry
 */
export type ModelStatus = 'idle' | 'downloading' | 'initialising' | 'ready' | 'error';

interface ClassifierState {
  modelStatus: ModelStatus;
  queueLength: number;
  isClassifying: boolean;
  downloadProgress: number; // 0.0–1.0 (maps to 0%–100%)
  setModelStatus: (status: ModelStatus) => void;
  setQueueLength: (len: number) => void;
  setIsClassifying: (v: boolean) => void;
  setDownloadProgress: (v: number) => void;
}

export const useClassifierStore = create<ClassifierState>((set) => ({
  modelStatus: 'idle',
  queueLength: 0,
  isClassifying: false,
  downloadProgress: 0,
  setModelStatus: (status) => set({ modelStatus: status }),
  setQueueLength: (len) => set({ queueLength: len }),
  setIsClassifying: (v) => set({ isClassifying: v }),
  setDownloadProgress: (v) => set({ downloadProgress: v }),
}));

/**
 * Named export for non-hook access (queue worker in src/llm/queue.ts).
 * Allows getState()/setState() calls outside React component lifecycle.
 * Usage: classifierStore.getState().setQueueLength(n)
 */
export const classifierStore = useClassifierStore;
