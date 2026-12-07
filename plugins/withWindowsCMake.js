const { withGradleProperties } = require('expo/config-plugins');

/** Ninja bundled with CMake 3.31 supports Windows long paths (Expo SDK 58). */
module.exports = function withWindowsCMake(config) {
  if (process.platform !== 'win32') return config;
  return withGradleProperties(config, (result) => {
    result.modResults = result.modResults.filter((item) => item.key !== 'android.cmakeVersion');
    result.modResults.push({ type: 'property', key: 'android.cmakeVersion', value: '3.31.6' });
    return result;
  });
};
