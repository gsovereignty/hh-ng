const { withXcodeProject } = require('@expo/config-plugins');

/**
 * Re-applies iOS build settings that physical-device dev builds need but that
 * `expo prebuild` does not set on its own (the ios/ project is gitignored/CNG,
 * so anything set by hand in Xcode is wiped on regen). Runs on every prebuild.
 *
 * - ENABLE_USER_SCRIPT_SANDBOXING = NO (always): the React Native run-script
 *   writes the Metro server IP to ip.txt inside the .app for physical-device
 *   builds; script sandboxing blocks that write and fails the build with
 *   "Sandbox: bash deny file-write-create .../ip.txt".
 * - DEVELOPMENT_TEAM + CODE_SIGN_STYLE (only if APPLE_TEAM_ID is set in the
 *   environment): lets `expo run:ios --device <udid>` sign without opening the
 *   project in Xcode first. Kept in env, not the repo, so each engineer uses
 *   their own team (find yours: the OU field of your "Apple Development" cert).
 */
const withIosDeviceBuildSettings = (config) => {
  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const teamId = process.env.APPLE_TEAM_ID;
    const buildConfigs = project.pbxXCBuildConfigurationSection();

    for (const key in buildConfigs) {
      const settings = buildConfigs[key] && buildConfigs[key].buildSettings;
      if (!settings) continue; // skip comment entries

      settings.ENABLE_USER_SCRIPT_SANDBOXING = 'NO';

      if (teamId) {
        settings.DEVELOPMENT_TEAM = teamId;
        settings.CODE_SIGN_STYLE = 'Automatic';
      }
    }

    return cfg;
  });
};

module.exports = withIosDeviceBuildSettings;
