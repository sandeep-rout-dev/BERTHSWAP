import { build } from 'vite';
/** Builds the website once before the browser tests, so they check exactly what people would get. */
export default async function setup() { await build({ configFile: `${import.meta.dirname}/../vite.config.ts` }); }
