const fs = require('node:fs');
const path = require('node:path');
const { Buffer } = require('node:buffer');

function prepareSigning(env) {
  for (const name of [
    'ANDROID_KEYSTORE_BASE64',
    'ANDROID_KEYSTORE_PASSWORD',
    'ANDROID_KEY_ALIAS',
    'RUNNER_TEMP',
    'GITHUB_ENV',
  ]) {
    if (!env[name] || /[\r\n]/.test(env[name]))
      throw new Error(
        `Missing or invalid ${name}. Configure GitHub repository secrets before building Android releases.`,
      );
  }
  const encoded = env.ANDROID_KEYSTORE_BASE64;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw new Error('ANDROID_KEYSTORE_BASE64 must contain a single base64 line');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 128 || bytes.toString('base64') !== encoded)
    throw new Error('Invalid keystore encoding');
  const directory = path.join(env.RUNNER_TEMP, 'kittyhelper-signing');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const store = path.join(directory, 'release.keystore');
  fs.writeFileSync(store, bytes, { mode: 0o600 });
  fs.appendFileSync(
    env.GITHUB_ENV,
    `KITTY_ANDROID_KEYSTORE_PATH=${store}\nKITTY_REQUIRE_ANDROID_SIGNING=1\n`,
  );
  // Password/alias are passed directly to the Gradle step, never written into source or logs.
  return store;
}

if (require.main === module) {
  try {
    prepareSigning(process.env);
    console.log('Android release keystore restored in the temporary runner directory.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { prepareSigning };
