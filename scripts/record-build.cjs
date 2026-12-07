const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getConfig } = require('expo/config');

async function recordBuild(platform, file, env = process.env) {
  if (!['android', 'ios'].includes(platform)) throw new Error('Expected android or ios');
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  const { exp } = getConfig(path.resolve(__dirname, '..'));
  const info = {
    file: path.basename(file),
    platform,
    version: exp.version,
    buildNumber: platform === 'ios' ? exp.ios.buildNumber : String(exp.android.versionCode),
    applicationId: platform === 'ios' ? exp.ios.bundleIdentifier : exp.android.package,
    signing: platform === 'ios' ? 'unsigned-requires-local-signing' : 'android-release-key',
    commit: env.GITHUB_SHA ?? null,
    run: env.GITHUB_RUN_NUMBER ?? null,
    sha256: hash.digest('hex'),
  };
  fs.writeFileSync(
    path.join(path.dirname(file), 'build-info.json'),
    JSON.stringify(info, null, 2) + '\n',
  );
  return info;
}
if (require.main === module) {
  recordBuild(process.argv[2], process.argv[3]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = { recordBuild };
