// src/llm/classifier.ts
// LLM classifier service — STUB for plan 01-03.
//
// This stub exports MODEL_FILENAME (consumed by DownloadProgress component).
// The full implementation (initClassifier, classifyNote, releaseClassifier,
// model download logic, LlamaContext lifecycle) is implemented in plan 01-02.
//
// IMPORTANT: Do NOT add LLM init logic here — plan 01-02 owns this file.

import * as FileSystem from 'expo-file-system';

// GGUF model filename — Qwen2.5-0.5B-Instruct Q4_K_M (~400 MB on disk)
// Must match the filename used in the model download step in plan 01-02.
export const MODEL_FILENAME = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';

// Model path in the device's document directory.
// Exported for use by plan 01-02 and any component needing the path.
export const MODEL_PATH = (FileSystem.documentDirectory ?? '') + MODEL_FILENAME;
