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
const android = join(app, 'android'), ndk = readdirSync(join(sdk, 'ndk')).sort().at(-1), gradle = join(android, 'build.gradle'), props = join(android, 'gradle.properties');
writeFileSync(props, `${readFileSync(props, 'utf8')}\nandroid.builder.sdkDownload=false\nreactNativeArchitectures=arm64-v8a,x86_64\norg.gradle.jvmargs=-Xmx3072m\norg.gradle.workers.max=6\n`);
// The newest NDK that is installed, instead of one that would have to be downloaded.
writeFileSync(gradle, `ext { ndkVersion = "${ndk}" }\n${readFileSync(gradle, 'utf8')}`.replace(/^(ext \{ ndkVersion = "[^"]+" \})\n([\s\S]*?buildscript \{)/, '$2\n  $1'));
writeFileSync(join(android, 'local.properties'), `sdk.dir=${sdk.replaceAll('\\', '/')}\n`);
const windows = process.platform === 'win32';
run(windows ? 'cmd.exe' : './gradlew', [...(windows ? ['/c', '.\\gradlew.bat'] : []), 'assembleRelease', '--no-daemon', '--console=plain'], { cwd: android, env: { ...process.env, NODE_ENV: 'production', GRADLE_USER_HOME: join(folder, 'gradle'), EXPO_NO_TELEMETRY: '1' } });
const out = join(folder, 'berthswap-simulation.apk');
mkdirSync(folder, { recursive: true });
copyFileSync(join(android, 'app/build/outputs/apk/release/app-release.apk'), out);
console.log(`Ready: ${out}`);
