const { withAppBuildGradle } = require('expo/config-plugins');

const signing = `
// kittyhelper: CI release signing, credentials stay in the process environment
if (System.getenv('KITTY_REQUIRE_ANDROID_SIGNING') == '1') {
    def releaseStorePath = System.getenv('KITTY_ANDROID_KEYSTORE_PATH')
    def releaseStorePassword = System.getenv('KITTY_ANDROID_KEYSTORE_PASSWORD')
    def releaseKeyAlias = System.getenv('KITTY_ANDROID_KEY_ALIAS')
    if (!releaseStorePath || !releaseStorePassword || !releaseKeyAlias || !file(releaseStorePath).isFile()) {
        throw new GradleException('Release signing is required. Configure the Android signing secrets; debug signing is forbidden for this build.')
    }
    android.signingConfigs.create('kittyRelease') {
        storeFile file(releaseStorePath)
        storePassword releaseStorePassword
        keyAlias releaseKeyAlias
        keyPassword releaseStorePassword
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.kittyRelease
}
`;

module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (result) => {
    if (result.modResults.language !== 'groovy')
      throw new Error('Expected Expo Groovy build.gradle');
    if (!result.modResults.contents.includes('// kittyhelper: CI release signing'))
      result.modResults.contents += signing;
    return result;
  });
};
