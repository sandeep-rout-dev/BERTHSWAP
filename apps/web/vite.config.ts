import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Makes the showcase its own home page, with its icon beside it, so that it works in any folder. */
const standalone: Plugin = {
  name: 'standalone', enforce: 'post', transformIndexHtml: (html) => html.replace('"/icon.svg"', '"./icon.svg"'),
  generateBundle(_, files) { files['replay.html']!.fileName = 'index.html'; this.emitFile({ type: 'asset', fileName: 'icon.svg', source: readFileSync(`${import.meta.dirname}/public/icon.svg`) }); },
};
/** The whole site by default. `--mode showcase` builds only the showcase, for hosting anywhere as plain files. */
export default defineConfig(({ mode }) => {
  const page = (name: string) => `${import.meta.dirname}/${name}.html`, alone = mode === 'showcase';
  return {
    root: import.meta.dirname, base: alone ? './' : '/', plugins: [react(), ...(alone ? [standalone] : [])], logLevel: 'warn', ...(alone && { publicDir: false as const }),
    build: { target: 'es2023', modulePreload: { polyfill: false }, assetsInlineLimit: 0, outDir: alone ? 'dist-showcase' : 'dist', emptyOutDir: true, rollupOptions: { input: alone ? { index: page('replay') } : { index: page('index'), control: page('control'), staff: page('staff'), replay: page('replay') } } },
  };
});
