const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withPrivateData(config) {
  return withAndroidManifest(config, (result) => {
    const application = result.modResults.manifest.application?.[0];
    if (application) application.$['android:allowBackup'] = 'false';
    // Only ordinary reminders: no special exact-alarm access or remote push.
    result.modResults.manifest['uses-permission'] = (
      result.modResults.manifest['uses-permission'] || []
    ).filter(
      (permission) =>
        !['android.permission.SCHEDULE_EXACT_ALARM', 'android.permission.USE_EXACT_ALARM'].includes(
          permission.$['android:name'],
        ),
    );
    result.modResults.manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    for (const permission of [
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_EXACT_ALARM',
    ]) {
      result.modResults.manifest['uses-permission'].push({
        $: { 'android:name': permission, 'tools:node': 'remove' },
      });
    }
    return result;
  });
};
