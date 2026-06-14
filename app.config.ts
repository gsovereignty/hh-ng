import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Nostr Topic Client',
  slug: 'nostr-topic-client',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.nostr.topicclient',
  },
  android: {
    package: 'com.nostr.topicclient',
  },
  web: {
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
        enableOpenCLAndHexagon: true,    // Android OpenCL/Hexagon acceleration (gracefully falls back to CPU)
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
    './plugins/withIosDeviceBuildSettings', // keeps ENABLE_USER_SCRIPT_SANDBOXING=NO + signing team across prebuilds
  ],
  experiments: {
    typedRoutes: true,
  },
});
