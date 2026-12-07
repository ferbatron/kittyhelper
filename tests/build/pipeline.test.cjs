const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Buffer } = require('node:buffer');
const { spawnSync } = require('node:child_process');
const { prepareSigning } = require('../../scripts/prepare-android-signing.cjs');
const { createKey } = require('../../scripts/create-android-key.cjs');

test('CI build numbers increase without changing the production application identity', () => {
  const read = (number) =>
    spawnSync(
      process.execPath,
      [
        '-e',
        "const {exp}=require('expo/config').getConfig(process.cwd()); console.log(JSON.stringify({android:exp.android,ios:exp.ios}));",
      ],
      {
        cwd: path.resolve(__dirname, '../..'),
        env: { ...process.env, APP_VARIANT: 'production', KITTY_BUILD_NUMBER: number },
        encoding: 'utf8',
      },
    );
  for (const number of ['1001', '1002']) {
    const result = read(number);
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(result.stdout);
    assert.equal(config.android.package, 'app.kittyhelper.mobile');
    assert.equal(config.ios.bundleIdentifier, 'app.kittyhelper.mobile');
    assert.equal(config.android.versionCode, Number(number));
    assert.equal(config.ios.buildNumber, number);
  }
  assert.notEqual(read('NaN').status, 0);
  assert.notEqual(read('2100000001').status, 0);
});

test('keystore restoration fails before writing files when secrets are absent or malformed', () => {
  assert.throws(() => prepareSigning({}), /ANDROID_KEYSTORE_BASE64/);
  assert.throws(
    () =>
      prepareSigning({
        ANDROID_KEYSTORE_BASE64: 'invalid',
        ANDROID_KEYSTORE_PASSWORD: 'password',
        ANDROID_KEY_ALIAS: 'alias',
        RUNNER_TEMP: os.tmpdir(),
        GITHUB_ENV: 'not-used',
      }),
    /encoding/,
  );
});

test('keystore is restored outside source and password is never written to GITHUB_ENV', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kitty-signing-'));
  try {
    const bytes = Buffer.alloc(256, 42);
    const envFile = path.join(directory, 'github-env');
    const store = prepareSigning({
      RUNNER_TEMP: directory,
      GITHUB_ENV: envFile,
      ANDROID_KEYSTORE_BASE64: bytes.toString('base64'),
      ANDROID_KEYSTORE_PASSWORD: 'private-test-password',
      ANDROID_KEY_ALIAS: 'kittyhelper',
    });
    assert.deepEqual(fs.readFileSync(store), bytes);
    const env = fs.readFileSync(envFile, 'utf8');
    assert.match(env, /KITTY_REQUIRE_ANDROID_SIGNING=1/);
    assert.ok(!env.includes('private-test-password'));
    assert.ok(!env.includes(bytes.toString('base64')));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('key creation refuses to replace an existing signing identity', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kitty-identity-'));
  try {
    const store = path.join(directory, 'android-release.keystore');
    fs.writeFileSync(store, 'existing-key');
    assert.throws(() => createKey(directory, 'must-not-run-keytool'), /refusing to replace/);
    assert.equal(fs.readFileSync(store, 'utf8'), 'existing-key');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
