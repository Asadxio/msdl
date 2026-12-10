const { withGradleProperties } = require('expo/config-plugins');

/**
 * Ensures R8 minification and Android resource shrinking persist across `expo prebuild --clean`.
 */
module.exports = function withReleaseOptimization(config) {
  return withGradleProperties(config, (mod) => {
    const upsertProp = (key, value) => {
      const idx = mod.modResults.findIndex((item) => item.type === 'property' && item.key === key);
      if (idx >= 0) {
        mod.modResults[idx].value = String(value);
      } else {
        mod.modResults.push({ type: 'property', key, value: String(value) });
      }
    };
    upsertProp('android.enableMinifyInReleaseBuilds', 'true');
    upsertProp('android.enableShrinkResourcesInReleaseBuilds', 'true');
    return mod;
  });
};
