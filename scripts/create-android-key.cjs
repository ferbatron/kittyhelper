const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

function createKey(directory, keytool) {
  const store = path.join(directory, 'android-release.keystore');
  const secretFile = path.join(directory, 'github-android-secrets.json');
  if (fs.existsSync(store) || fs.existsSync(secretFile))
    throw new Error(
      'Signing files already exist. Keep the existing key for app updates; refusing to replace it.',
    );
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const password = crypto.randomBytes(32).toString('base64url');
  const alias = 'kittyhelper';
  const result = spawnSync(
    keytool,
    [
      '-genkeypair',
      '-noprompt',
      '-storetype',
      'PKCS12',
      '-alias',
      alias,
      '-keyalg',
      'RSA',
      '-keysize',
      '4096',
      '-validity',
      '10000',
      '-keystore',
      store,
      '-storepass:env',
      'KITTY_GENERATED_STORE_PASSWORD',
      '-keypass:env',
      'KITTY_GENERATED_STORE_PASSWORD',
      '-dname',
      'CN=KittyHelper, OU=Mobile, O=KittyHelper, C=US',
    ],
    { env: { ...process.env, KITTY_GENERATED_STORE_PASSWORD: password }, encoding: 'utf8' },
  );
  if (result.error || result.status !== 0)
    throw new Error(
      'keytool could not create the keystore. Check JAVA_HOME / JDK 21. ' +
        (result.error?.message ?? result.stderr),
    );
  fs.chmodSync(store, 0o600);
  fs.writeFileSync(
    secretFile,
    JSON.stringify(
      {
        ANDROID_KEYSTORE_BASE64: fs.readFileSync(store).toString('base64'),
        ANDROID_KEYSTORE_PASSWORD: password,
        ANDROID_KEY_ALIAS: alias,
      },
      null,
      2,
    ) + '\n',
    { mode: 0o600, flag: 'wx' },
  );
  return { store, secretFile };
}

if (require.main === module) {
  const directory = path.resolve(__dirname, '..', '.secrets');
  const keytool = process.env.JAVA_HOME
    ? path.join(
        process.env.JAVA_HOME,
        'bin',
        process.platform === 'win32' ? 'keytool.exe' : 'keytool',
      )
    : 'keytool';
  try {
    const result = createKey(directory, keytool);
    console.log('Created signing key:', result.store);
    console.log('GitHub secret values are in:', result.secretFile);
    console.log('Back up both files privately. Secret values have not been printed.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { createKey };
