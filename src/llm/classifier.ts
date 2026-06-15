// src/llm/classifier.ts
// LLM classifier service — full implementation.
// Source: RESEARCH.md Pattern 3 (llama.rn init), Pattern 4 (classification call),
//         PATTERNS.md src/llm/classifier.ts
//
// Security mitigations (T-02-04):
//   - Module-level singleton: never call initLlama twice without releasing first
//   - releaseClassifier() nulls the singleton so re-init is safe after release
//
// Anti-pattern guard: Never call classifyNote() inside a render cycle.
// Always call from the background queue worker (src/llm/queue.ts).

import { initLlama, LlamaContext } from 'llama.rn';
import * as FileSystem from 'expo-file-system/legacy';
import { buildClassificationPrompt } from './prompt';

// GGUF model filename — Qwen2.5-0.5B-Instruct Q4_K_M (~491 MB on disk)
// Confirmed filename from HuggingFace: https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF
// Exported so DownloadProgress component and useModelDownload hook can reference it.
export const MODEL_FILENAME = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';

// Model path in the device's document directory.
// documentDirectory persists across app restarts (not cacheDirectory).
// Exported for use by useModelDownload and any component needing the path.
export const MODEL_PATH = (FileSystem.documentDirectory ?? '') + MODEL_FILENAME;

// Module-level singleton — never call initLlama twice without releasing first (Pitfall 4)
// Hold as null initially; set by initClassifier(), cleared by releaseClassifier().
let llamaContext: LlamaContext | null = null;

/**
 * Initialise the llama.rn context for on-device inference.
 *
 * Returns the existing context if already initialised (idempotent).
 * Must be called AFTER the GGUF model file is confirmed present on disk.
 *
 * iOS: n_gpu_layers: 99 offloads all layers to Metal GPU.
 *   Requires "Extended Virtual Addressing" + "Increased Memory Limit" entitlements
 *   (set via llama.rn plugin enableEntitlements: true in app.config.ts, Pitfall 2).
 *   Metal is NOT available in the iOS Simulator — physical device required.
 *
 * Android: n_gpu_layers: 99 attempts OpenCL on Adreno GPUs; falls back to CPU gracefully.
 *   Q4_K_M may not benefit from OpenCL on all Adreno variants — CPU fallback is silent.
 */
export async function initClassifier(): Promise<LlamaContext> {
  if (llamaContext) return llamaContext;
  llamaContext = await initLlama({
    // MODEL_PATH already carries a single `file://` prefix (from FileSystem.documentDirectory).
    // Pass it as-is: llama.rn strips exactly one `file://` to derive the POSIX path it opens.
    // Do NOT re-prefix — `file://${MODEL_PATH}` yields a double prefix that fails to load.
    model: MODEL_PATH,
    use_mlock: true,  // Prevent memory swapping (important for 400MB+ models)
    n_ctx: 1024,      // Context window: ~500 tokens input headroom (RESEARCH.md Pattern 4)
    n_gpu_layers: 99, // All layers to Metal (iOS) / OpenCL (Android Adreno); auto-falls back to CPU
  });
  return llamaContext;
}

/**
 * Release the llama.rn context and free native memory.
 *
 * Call this on app background / unmount to prevent native memory leaks (Pitfall 4).
 * After release, initClassifier() may be called again safely.
 */
export async function releaseClassifier(): Promise<void> {
  if (llamaContext) {
    await llamaContext.release();
    llamaContext = null;
  }
}

/**
 * Classify a Nostr note into a topic name using the on-device LLM.
 *
 * @param noteContent - Raw note content (untrusted relay data — sanitised in prompt builder)
 * @param topicRegistry - Current canonical topic names for in-prompt deduplication (D-08)
 * @returns Trimmed topic name string from the LLM output
 * @throws Error if the classifier has not been initialised via initClassifier()
 *
 * Completion parameters:
 *   n_predict: 12 — topic names are 2–4 words; short window prevents rambling
 *   temperature: 0.1 — low randomness for consistent topic naming (D-09 canonical stability)
 *   stop tokens — prevent instruction override attempts; halt at newline or EOS markers
 *
 * IMPORTANT: Never call this from a render cycle. Only call from the queue worker.
 */
export async function classifyNote(
  noteContent: string,
  topicRegistry: string[]
): Promise<string> {
  if (!llamaContext) {
    throw new Error('Classifier not initialised — call initClassifier() first');
  }
  const prompt = buildClassificationPrompt(noteContent, topicRegistry);
  const result = await llamaContext.completion({
    prompt,
    n_predict: 12,      // Topic names are short — 2–4 words (safety margin for rare verbose outputs)
    temperature: 0.1,   // Low randomness for consistent, canonical topic names
    top_k: 10,
    top_p: 0.9,
    stop: ['\n', '<|im_end|>', '<|endoftext|>'],
  });
  return result.text.trim();
}
