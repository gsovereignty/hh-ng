// metro.config.js — MUST add 'sql' or Drizzle migrations fail at runtime (Pitfall 3)
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Add 'sql' extension so Metro can bundle Drizzle migration SQL files (Pitfall 3)
config.resolver.sourceExts.push('sql');

module.exports = withNativeWind(config, { input: './global.css' });
