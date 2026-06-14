// src/hooks/useModelDownload.ts
// React hook for downloading the GGUF model file and initialising the llama.rn classifier.
// Source: RESEARCH.md Pattern 5 (GGUF download), Open Question 5 (legacy API confirmed),
//         PATTERNS.md src/hooks/useModelDownload.ts
//
// Storage: documentDirectory (not cacheDirectory) — ~491 MB file must survive restarts.
// API: expo-file-system legacy API (createDownloadResumable) — confirmed working per
//      RESEARCH.md Open Question 5 resolution.
//
// Security mitigations:
//   T-02-03: Verify downloaded file size > 450 MB (range check) before init.
//            Exact byte count not exposed by HuggingFace; range check is robust.
//   T-02-04: initClassifier() singleton guard prevents double-allocation.

import { useEffect, useCallback, useRef } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { MODEL_PATH, MODEL_FILENAME, initClassifier } from '../llm/classifier';
import { useClassifierStore } from '../stores/classifier';

// Confirmed HuggingFace resolve URL for Qwen2.5-0.5B-Instruct Q4_K_M GGUF
// Verified at: https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/tree/main
// Size: ~491 MB (range check: > 450 MB, T-02-03)
const MODEL_URL =
  'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/' + MODEL_FILENAME;

// Minimum acceptable file size in bytes (~450 MB) — range check for integrity (T-02-03)
// The file is ~491 MB; asserting > 450 MB detects truncated / failed downloads
// while avoiding brittle exact-byte assertions against a CDN that may vary.
const MIN_EXPECTED_BYTES = 450 * 1024 * 1024; // 450 MB in bytes

/**
 * useModelDownload — manages the full model lifecycle:
 *   1. Check if model already exists on disk (skip download if present + valid)
 *   2. Download GGUF to documentDirectory with progress reported to classifier store
 *   3. Verify downloaded file size (integrity check, T-02-03)
 *   4. Initialise the llama.rn classifier context
 *   5. Set modelStatus → 'ready'
 *
 * Exposes a `start()` function so callers can trigger the download on demand
 * (e.g. from the channel list screen after user confirms Wi-Fi).
 *
 * In Phase 1, callers may invoke start() on mount to begin immediately.
 * Phase 2 will wrap this in the polished onboarding flow (D-04).
 *
 * State transitions:
 *   idle → downloading → initialising → ready
 *   idle → initialising → ready  (if file already present)
 *   * → error  (on any failure)
 */
export function useModelDownload() {
  const setModelStatus = useClassifierStore((s) => s.setModelStatus);
  const setDownloadProgress = useClassifierStore((s) => s.setDownloadProgress);
  const isStarted = useRef(false);

  const start = useCallback(async () => {
    // Guard against concurrent invocations (e.g. double mount in Strict Mode)
    if (isStarted.current) return;
    isStarted.current = true;

    try {
      // Step 1: Check if model file already exists with valid size
      // InfoOptions does not accept { size: true }; size is always present when exists: true
      const fileInfo = await FileSystem.getInfoAsync(MODEL_PATH);

      if (fileInfo.exists && fileInfo.size && fileInfo.size > 0) {
        // Model already present — skip download, go straight to init
        console.log(
          `[useModelDownload] Model already present (${fileInfo.size} bytes), skipping download`
        );
        setModelStatus('initialising');
        await initClassifier();
        setModelStatus('ready');
        return;
      }

      // Step 2: Model absent — start download
      setModelStatus('downloading');
      setDownloadProgress(0);

      console.log(`[useModelDownload] Starting download: ${MODEL_URL}`);

      // Legacy API (createDownloadResumable) — confirmed working per RESEARCH.md Open Question 5
      // Progress callback reports totalBytesWritten / totalBytesExpectedToWrite → 0.0–1.0
      const downloadResumable = FileSystem.createDownloadResumable(
        MODEL_URL,
        MODEL_PATH,
        {},
        ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
          if (totalBytesExpectedToWrite > 0) {
            setDownloadProgress(totalBytesWritten / totalBytesExpectedToWrite);
          }
        }
      );

      const result = await downloadResumable.downloadAsync();

      if (!result?.uri) {
        throw new Error('[useModelDownload] Download completed but result.uri is null');
      }

      // Step 3: Integrity check — verify downloaded file size (T-02-03)
      // InfoOptions does not accept { size: true }; size is always present when exists: true
      const downloadedInfo = await FileSystem.getInfoAsync(result.uri);
      const downloadedSize = downloadedInfo.exists ? (downloadedInfo.size ?? 0) : 0;

      if (downloadedSize < MIN_EXPECTED_BYTES) {
        throw new Error(
          `[useModelDownload] Downloaded file too small: ${downloadedSize} bytes ` +
          `(expected > ${MIN_EXPECTED_BYTES} bytes). Download may be truncated or corrupted.`
        );
      }

      console.log(`[useModelDownload] Download complete: ${downloadedSize} bytes`);

      // Step 4: Initialise classifier
      setModelStatus('initialising');
      await initClassifier();

      // Step 5: Ready
      setModelStatus('ready');
      console.log('[useModelDownload] Classifier ready');
    } catch (error) {
      console.error('[useModelDownload] Error:', error);
      setModelStatus('error');
    }
  }, [setModelStatus, setDownloadProgress]);

  return { start };
}
