const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

/** Unencrypted connections are allowed only to the demo server on this very device's loopback address, reached over a USB cable. */
const RULES = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config>
</network-security-config>
`;
module.exports = (config) => withDangerousMod(withAndroidManifest(config, (c) => { c.modResults.manifest.application[0].$['android:networkSecurityConfig'] = '@xml/local_only'; return c; }), ['android', (c) => {
  const folder = join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'local_only.xml'), RULES);
  return c;
}]);
