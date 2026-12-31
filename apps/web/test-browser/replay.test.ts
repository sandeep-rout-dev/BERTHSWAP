import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { expect, test } from 'vitest';
import { button, faults, sideways, world } from './browser.ts';

const w = world();
type P = Awaited<ReturnType<typeof w.open>>;
async function playAll(p: P) {
  for (const id of ['D02', 'D03', 'D04']) { const c = p.getByTestId(id); expect(await c.getByTestId('verdict').count()).toBe(0); await c.getByRole('button', { name: 'Work it out' }).click(); expect(await c.getByTestId('verdict').innerText()).toMatch(/Yes$/); }
  const d = p.getByTestId('D08'); for (let i = 0; i < 6; i++) await d.getByRole('button', { name: 'Next step' }).click(); expect(await d.innerText()).toContain('This was not used.'); expect(await d.getByTestId('verdict').innerText()).toMatch(/Yes$/);
}
test('F127, F128: all four cases play, expected beside actual, and replay', async () => {
  const p = await w.open({ path: '/replay', viewport: { width: 1280, height: 900 } }); await playAll(p); expect(await p.getByTestId('D02').getByTestId('side').allInnerTexts()).toEqual([expect.stringContaining('0 helped'), expect.stringContaining('3 helped')]); expect(await p.getByTestId('D04').locator('[data-clash]').count()).toBe(2); expect(await faults(p, 'replay')).toEqual([]);
  await p.getByTestId('D02').getByRole('button', { name: 'Replay this case' }).click(); await p.getByTestId('D02').getByText('Before').first().waitFor(); expect(await p.getByTestId('D02').getByTestId('verdict').count()).toBe(0);
});
test('F217: a saved decision is checked in the browser, and a changed one is refused', async () => { const p = await w.open({ path: '/replay' }); await button(p, 'Load the decision for the second case').click(); await p.getByText(/The file itself proves/).waitFor(); const box = p.getByLabel('The decision'), text = await box.inputValue(); await box.fill(text.replace('"improved": 4', '"improved": 5')); await p.getByText(/Refused/).waitFor(); await box.fill(text); await p.getByText(/The file itself proves/).waitFor(); });
test('someone who installed the passenger site still gets the showcase at its address, never the wrong page', async () => { const p = await w.open(); await p.evaluate(async () => { await navigator.serviceWorker.ready; }); await p.reload(); await p.waitForFunction(() => !!navigator.serviceWorker.controller); await p.goto(`${w.url}/replay`); await p.getByRole('heading', { name: 'Three people who cannot swap in pairs' }).waitFor(); await p.context().setOffline(true); await p.goto(`${w.url}/replay`).catch(() => {}); await p.waitForTimeout(500); expect(await p.getByTestId('simulation').count() === 0 || await p.getByTestId('D02').count() > 0).toBe(true); });
test('fits a phone with the largest text, in the dark', async () => { const p = await w.open({ path: '/replay', viewport: { width: 360, height: 740 }, look: { size: 'largest', theme: 'dark' } }); await playAll(p); expect(await sideways(p)).toBe(0); for (const v of await p.getByTestId('verdict').locator('b').all()) expect(await v.evaluate((e) => e.getClientRects().length), 'a word broken over two lines').toBe(1); for (const h of await p.getByRole('columnheader', { name: 'Berth', exact: true }).all()) expect(await h.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length; }), 'Berth').toBe(1); expect(await faults(p, 'phone')).toEqual([]); });
test('the showcase works as plain files, in a subfolder, with no server behind it', async () => {
  await build({ configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)), mode: 'showcase' }); const dist = fileURLToPath(new URL('../dist-showcase/', import.meta.url)), asked: string[] = [];
  const s = createServer((q, r) => { asked.push(q.url!); const n = q.url === '/BERTHSWAP/' ? 'index.html' : q.url!.replace('/BERTHSWAP/', ''); readFile(dist + n).then((b) => { r.writeHead(200, { 'content-type': n.endsWith('.js') ? 'text/javascript' : n.endsWith('.css') ? 'text/css' : 'text/html' }); r.end(b); }, () => { r.writeHead(404); r.end(); }); }); await new Promise<void>((x) => s.listen(0, '127.0.0.1', x));
  try { const p = await w.open({ base: `http://127.0.0.1:${(s.address() as { port: number }).port}`, path: '/BERTHSWAP/' }); await playAll(p); expect(asked.filter((u) => !/^\/BERTHSWAP\/($|assets\/|icon\.svg$)/.test(u))).toEqual([]); expect(await p.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=icon]')!.href)).status)).toBe(200); expect(await p.getByRole('link', { name: /See the code/ }).getAttribute('href')).toContain('github.com'); } finally { s.close(); s.closeAllConnections(); }
});
