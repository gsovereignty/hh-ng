// src/components/DownloadProgress.tsx
// Model download progress UI — TOPIC-04 / D-04.
// Renders while modelStatus === 'downloading' (hidden otherwise).
//
// Shows:
//   - GGUF model file name (MODEL_FILENAME from classifier constants)
//   - Download percentage (Math.round(downloadProgress * 100))
//   - Downloaded / total size label (derived from ~400 MB known model size)
//
// Composes react-native-reusables Progress primitive per CLAUDE.md.
// Does NOT author any new generic UI primitives.

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useClassifierStore } from '@/src/stores/classifier';
import { MODEL_FILENAME } from '@/src/llm/classifier';
import { Progress } from '@/components/ui/progress';
import { Text } from '@/components/ui/text';

// Known approximate model size for the Qwen2.5-0.5B-Instruct Q4_K_M GGUF (~400 MB).
// Used to derive a human-readable "120 MB / 400 MB" label.
const MODEL_SIZE_MB = 400;

/**
 * Formats downloaded/total size as "X MB / Y MB".
 * Uses the download progress fraction against the known model size.
 */
function formatDownloadSize(progress: number): string {
  const downloadedMb = Math.round(progress * MODEL_SIZE_MB);
  return `${downloadedMb} MB / ${MODEL_SIZE_MB} MB`;
}

export function DownloadProgress() {
  const modelStatus = useClassifierStore((s) => s.modelStatus);
  const downloadProgress = useClassifierStore((s) => s.downloadProgress);

  // Render nothing unless the model is actively downloading (TOPIC-04)
  if (modelStatus !== 'downloading') {
    return null;
  }

  const percentage = Math.round(downloadProgress * 100);
  const sizeLabel = formatDownloadSize(downloadProgress);

  return (
    <View style={styles.container}>
      {/* File name + percentage on one row */}
      <View style={styles.header}>
        <Text variant="small" style={styles.filename} numberOfLines={1}>
          {MODEL_FILENAME}
        </Text>
        <Text variant="small" style={styles.percentage}>
          {percentage}%
        </Text>
      </View>

      {/* Progress bar — react-native-reusables Progress component */}
      <Progress
        value={percentage}
        className="h-2 rounded-full"
      />

      {/* Download size label below the bar */}
      <Text variant="muted" style={styles.sizeLabel}>
        {sizeLabel}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  filename: {
    flex: 1,
    marginRight: 8,
    fontFamily: 'monospace',
  },
  percentage: {
    fontWeight: '600',
    minWidth: 36,
    textAlign: 'right',
  },
  sizeLabel: {
    textAlign: 'right',
  },
});
