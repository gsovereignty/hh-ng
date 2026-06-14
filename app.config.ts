import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Nostr Topic Client',
  slug: 'nostr-topic-client',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.nostr.topicclient',
  },
  android: {
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#ffffff',
    },
    package: 'com.nostr.topicclient',
  },
  web: {
    favicon: './assets/favicon.png',
    bundler: 'metro',
  },
  plugins: [
    'expo-router',
    [
      'llama.rn',
      {
        enableEntitlements: true,        // iOS Metal entitlements (Pitfall 2: prevents OOM on 400MB model)
        entitlementsProfile: 'production',
        forceCxx20: true,
        enableOpenCL: true,              // Android OpenCL acceleration (gracefully falls back to CPU)
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          buildArchs: ['arm64-v8a'],     // arm64 only — excludes 32-bit and x86 to reduce APK size
        },
      },
    ],
    'expo-sqlite',
    'expo-secure-store',
  ],
  experiments: {
    typedRoutes: true,
  },
});
