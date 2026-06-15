import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Nostr Topic Client',
  slug: 'nostr-topic-client',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.nostr.topicclient',
    // NOTE: The llama.rn-recommended Metal memory entitlements
    // (com.apple.developer.kernel.increased-memory-limit + extended-virtual-addressing)
    // are intentionally NOT set here. They are restricted capabilities that require a
    // paid Apple Developer account with the capability registered on the App ID;
    // a personal/free team's provisioning profile rejects them at build time
    // ("Provisioning Profile does not support the Increased Memory Limit capability").
    // The 8GB iPhone 16 Pro's default per-app memory budget accommodates the ~491MB
    // Q4_K_M model. Re-enable these (and register the App ID capabilities) if we move
    // to a larger model or hit memory pressure on lower-RAM devices.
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
