// Builds an installable Android file for the demo: node apps/mobile/android.mjs
// It uses the Android SDK already on this computer and never downloads parts into it.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, check, folder, prepare, run } from './prepare.mjs';

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
if (!sdk || !existsSync(sdk)) throw new Error('Set ANDROID_HOME to your Android SDK first.');
prepare();
check();
rmSync(join(app, 'android'), { recursive: true, force: true });
run(process.execPath, ['node_modules/expo/bin/cli', 'prebuild', '--platform', 'android', '--no-install']);
const android = join(app, 'android'), newest = (part, name = (x) => x) => readdirSync(join(sdk, part)).map(name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1), ndk = newest('ndk'), tools = newest('build-tools'), platform = newest('platforms', (x) => x.replace('android-', '')), gradle = join(android, 'build.gradle'), props = join(android, 'gradle.properties');
writeFileSync(props, `${readFileSync(props, 'utf8')}\nandroid.builder.sdkDownload=false\nreactNativeArchitectures=arm64-v8a,x86_64\norg.gradle.jvmargs=-Xmx3072m\norg.gradle.workers.max=6\n`);
// The newest parts that are installed, instead of ones that would have to be downloaded.
writeFileSync(gradle, readFileSync(gradle, 'utf8').replace('buildscript {', `buildscript {\n  ext { ndkVersion = "${ndk}"; buildToolsVersion = "${tools}"; compileSdkVersion = ${parseInt(platform, 10)}; targetSdkVersion = ${parseInt(platform, 10)} }`));
writeFileSync(join(android, 'local.properties'), `sdk.dir=${sdk.replaceAll('\\', '/')}\n`);
const windows = process.platform === 'win32';
// Some Android tools on Windows still stop at 260 characters, so the build runs from a borrowed drive letter that is given back afterwards.
const letter = windows ? [...'ZYXWVUTSR'].find((l) => !existsSync(`${l}:/`)) : null, short = letter ? `${letter}:/` : `${folder}/`;
if (letter) run('subst.exe', [`${letter}:`, folder]);
try {
  run(windows ? 'cmd.exe' : './gradlew', [...(windows ? ['/c', '.\\gradlew.bat'] : []), 'assembleRelease', '--no-daemon', '--console=plain'], { cwd: `${short}apps/mobile/android`, env: { ...process.env, NODE_ENV: 'production', GRADLE_USER_HOME: join(folder, 'gradle'), EXPO_NO_TELEMETRY: '1' } });
} finally { if (letter) run('subst.exe', [`${letter}:`, '/D']); }
const out = join(folder, 'berthswap-simulation.apk');
mkdirSync(folder, { recursive: true });
copyFileSync(join(android, 'app/build/outputs/apk/release/app-release.apk'), out);
console.log(`Ready: ${out}`);
