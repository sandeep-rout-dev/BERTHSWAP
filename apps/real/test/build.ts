import { build } from 'vite';
export default async function setup() { const before = process.env['NODE_ENV']; process.env['NODE_ENV'] = 'production'; try { await build({ configFile: `${import.meta.dirname}/../web/vite.config.ts`, mode: 'production' }); } finally { if (before === undefined) delete process.env['NODE_ENV']; else process.env['NODE_ENV'] = before; } }
