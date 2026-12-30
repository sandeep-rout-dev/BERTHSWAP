const { getDefaultConfig } = require('expo/metro-config');
const { existsSync } = require('node:fs');
const { join, resolve } = require('node:path');

// The app shares rules, wording and offline code with the website, straight from the repository's packages.
const root = resolve(__dirname, '../..'), config = getDefaultConfig(__dirname);
config.watchFolders = [join(root, 'packages'), join(root, 'fixtures')];
config.resolver.nodeModulesPaths = [join(__dirname, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;
config.resolver.resolveRequest = (context, name, platform) => {
  const own = /^@berthswap\/([a-z]+)$/.exec(name), file = own && join(root, 'packages', own[1], 'src/index.ts');
  return file && existsSync(file) ? { type: 'sourceFile', filePath: file } : context.resolveRequest(context, name, platform);
};
module.exports = config;
