import { build } from 'vite';
/** Builds the website once before the browser tests, so they check exactly what people would get. */
export default async function setup() {
  // The test tool sets NODE_ENV to "test", which would quietly give React's slower development version.
  const before = process.env['NODE_ENV'];
  process.env['NODE_ENV'] = 'production';
  try { await build({ configFile: `${import.meta.dirname}/../vite.config.ts`, mode: 'production' }); } finally { if (before === undefined) delete process.env['NODE_ENV']; else process.env['NODE_ENV'] = before; }
}
