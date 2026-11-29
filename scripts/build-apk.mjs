import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(homedir(), 'Library/Android/sdk');
if (!existsSync(sdk)) throw new Error('Install Android SDK and set ANDROID_HOME.');
const tools = join(sdk, 'build-tools', '36.0.0');
if (!existsSync(tools)) throw new Error('Android SDK Build-Tools 36.0.0 is required.');
const signing = process.env.YJZ_SIGNING_DIR ?? join(homedir(), '.android', 'yingjiezhuan');
mkdirSync(signing, { recursive: true, mode: 0o700 });
const key = join(signing, 'release.keystore'), passwordFile = join(signing, 'release-password');
if (existsSync(key) && !existsSync(passwordFile)) throw new Error(`Signing password missing: ${passwordFile}`);
if (!existsSync(passwordFile)) writeFileSync(passwordFile, randomBytes(32).toString('base64url'), { mode: 0o600 });
const env = { ...process.env, ANDROID_HOME: sdk, YJZ_SIGNING_PASSWORD: readFileSync(passwordFile, 'utf8').trim() };
const run = (command, args) => execFileSync(command, args, { cwd: root, env, stdio: 'inherit' });
if (!existsSync(key)) {
  run('keytool', ['-genkeypair', '-keystore', key, '-alias', 'yingjiezhuan', '-keyalg', 'RSA', '-keysize', '3072',
    '-validity', '36500', '-dname', 'CN=Yingjiezhuan Offline', '-storepass:env', 'YJZ_SIGNING_PASSWORD', '-keypass:env', 'YJZ_SIGNING_PASSWORD']);
  chmodSync(key, 0o600);
}
run('npm', ['run', 'build']);
run(resolve(root, 'android/gradlew'), ['-p', 'android', 'assembleRelease', '--no-daemon', ...process.argv.slice(2)]);
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const output = join(root, 'releases');
mkdirSync(output, { recursive: true });
const aligned = join(root, 'android/app/build/outputs/apk/release/app-release-aligned.apk');
const apk = join(output, `yingjiezhuan-${version}.apk`);
run(join(tools, 'zipalign'), ['-f', '-p', '4', join(root, 'android/app/build/outputs/apk/release/app-release-unsigned.apk'), aligned]);
run(join(tools, 'apksigner'), ['sign', '--ks', key, '--ks-key-alias', 'yingjiezhuan', '--ks-pass', 'env:YJZ_SIGNING_PASSWORD',
  '--key-pass', 'env:YJZ_SIGNING_PASSWORD', '--out', apk, aligned]);
run(join(tools, 'apksigner'), ['verify', '--verbose', apk]);
console.log(`APK: ${apk}`);
console.log(`Keep the signing directory private and backed up for future app updates: ${signing}`);
