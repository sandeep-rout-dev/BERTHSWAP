import { gunzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { harness } from './harness.ts';

const h = harness();
const get = (url: string) => h.app.inject({ method: 'GET', url });
describe('Serving the website', () => {
  test('the page comes with rules that stop outside scripts, framing and hidden uploads', async () => {
    const r = await get('/');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/^text\/html/);
    const csp = String(r.headers['content-security-policy']);
    for (const rule of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) expect(csp).toContain(rule);
    expect(csp).not.toMatch(/unsafe|\*|https?:/);
    expect(r.headers['permissions-policy']).toMatch(/geolocation=\(\).*camera=\(\)|camera=\(\).*geolocation=\(\)/);
  });
  test('named builds are kept, pages are always checked again', async () => {
    const page = await get('/'), script = /src="(\/assets\/[^"]+\.js)"/.exec(page.body)![1]!;
    expect(page.headers['cache-control']).toBe('no-cache');
    expect((await get('/sw.js')).headers['cache-control']).toBe('no-cache');
    expect((await get(script)).headers['cache-control']).toContain('immutable');
  });
  test('is sent compressed to browsers that accept it, and stays small', async () => {
    const page = await get('/'), files = ['/', ...[...page.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]!)]; let total = 0;
    for (const url of files) { const r = await h.app.inject({ method: 'GET', url, headers: { 'accept-encoding': 'gzip, br' } }); expect(r.headers['content-encoding']).toBe('gzip'); expect(r.headers['vary']).toBe('accept-encoding'); expect(gunzipSync(r.rawPayload).toString()).toBe((await get(url)).body); total += r.rawPayload.length; }
    expect(files.length).toBeGreaterThan(2); expect(total).toBeLessThan(150_000);
  });
  test('nothing outside the website folder can be reached', async () => { for (const u of ['/../package.json', '/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/src/main.tsx', '/assets/', '/.env']) expect((await get(u)).statusCode, u).toBe(404); });
  test('answers about riders are still never stored', async () => { expect((await get('/v1/health')).headers['cache-control']).toBe('no-store'); });
});
