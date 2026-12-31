import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export type Site = ReadonlyMap<string, { readonly type: string; readonly body: Buffer; readonly small: Buffer }>;
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

/** Reads the built website into memory. Only files found here can ever be served, so no address can reach anything else. */
export async function loadSite(folder = fileURLToPath(new URL('../../web/dist/', import.meta.url))): Promise<Site> {
  const site = new Map<string, { type: string; body: Buffer; small: Buffer }>();
  const names = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const f of names) {
    const path = join(f.parentPath, f.name), type = TYPES[extname(f.name)];
    if (!f.isFile() || !type) continue;
    const body = await readFile(path);
    site.set(`/${relative(folder, path).split(sep).join('/')}`, { type, body, small: gzipSync(body, { level: 9 }) });
  }
  for (const [url, name] of [['/', '/index.html'], ['/control', '/control.html'], ['/staff', '/staff.html'], ['/replay', '/replay.html']] as const) { const page = site.get(name); if (page) site.set(url, page); }
  return site;
}
export const SITE_HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'permissions-policy': 'geolocation=(), camera=(), microphone=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
} as const;
/** Only over HTTPS: tells browsers never to use an unencrypted connection to this address again. */
export const HTTPS_ONLY = { 'strict-transport-security': 'max-age=31536000' } as const;
