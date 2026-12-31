import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { real } from './harness.ts';

vi.setConfig({ testTimeout: 90_000 });
const r = real(true), problems: string[] = [], axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'); let b: Browser, url = '';
beforeAll(async () => { url = await r.app.listen({ host: '127.0.0.1', port: 0 }); b = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' })); });
afterAll(async () => { await b?.close(); expect(problems).toEqual([]); });
async function person(email: string, options: object = {}): Promise<Page> {
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 }, ...options })).newPage(); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => problems.push(e.message)); p.on('dialog', (d) => void d.accept()); p.on('request', (q) => { if (!q.url().startsWith(url)) problems.push(`outside: ${q.url()}`); });
  await p.goto(url); await p.getByLabel('Your e-mail address').fill(email); await p.getByRole('button', { name: 'Send me a code' }).click(); await p.getByLabel(/six digits/).fill((await vi.waitFor(() => { const c = r.mail.get(email); if (!c) throw new Error('no mail'); return c; }))); await p.getByLabel(/I am 18 or older/).check(); await p.getByRole('button', { name: 'Sign in' }).click(); await p.getByRole('heading', { name: 'My trips' }).waitFor(); return p;
}
async function add(p: Page, t: { pnr: string; coach: string; berth: string; want?: string }) {
  await p.getByRole('button', { name: 'Add a trip' }).click(); for (const [l, v] of [['PNR number', t.pnr], ['Train number', '12801'], ['Date you get on', '2027-01-12'], ['From (station code)', 'bbs'], ['To (station code)', 'ndls'], ['Coach', t.coach], ['Berth number', t.berth]] as const) await p.getByLabel(l, { exact: true }).fill(v);
  if (t.want) await p.getByLabel(t.want, { exact: true }).last().check(); else await p.getByLabel(/happy with mine/).check(); await p.getByRole('button', { name: 'Add trip' }).click(); await p.getByText('Your trip is added.').waitFor(); await p.getByRole('button', { name: /Train 12801/ }).click();
}
const looksRight = async (p: Page, where: string) => { await p.evaluate(axe); expect(await p.evaluate(async () => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((v: any) => `${v.id}: ${v.nodes[0].target}`)), where).toEqual([]); expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0); expect(await p.getByTestId('label').innerText()).toBe('Not a railway service'); };
const again = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('two people on one train: one asks, the other is interested, both learn where to go', async () => {
  const a = await person('asha@example.test'), d = await person('dev@example.test', { colorScheme: 'dark' }); await looksRight(a, 'empty'); await add(a, { pnr: '4512345678', coach: 's4', berth: '22', want: 'Lower (LB)' }); await a.getByText('Nobody else on your exact trip yet').waitFor(); await looksRight(a, 'alone'); expect(await a.locator('main').innerText()).toContain('S4, 22, Upper (UB)');
  await add(d, { pnr: '4598765432', coach: 'S5', berth: '9' }); await again(a); await a.getByRole('button', { name: 'Ask the person in S5, Lower (LB)' }).click(); await a.getByText('You asked').waitFor(); expect(await a.locator('main').innerText()).not.toMatch(/berth 9\b/); await looksRight(a, 'asked');
  await again(d); await d.getByText('Are you interested?').waitFor(); await looksRight(d, 'question'); await d.getByRole('button', { name: 'Yes, I would swap' }).click(); await d.getByText('Go to coach S4, berth 22').waitFor(); await again(a); await a.getByText('Go to coach S5, berth 9').waitFor(); await looksRight(a, 'agreed'); await looksRight(d, 'agreed, dark');
  await a.getByRole('button', { name: 'Cancel the swap' }).click(); await a.getByText('Cancelled. Keep your own berth.').waitFor(); await again(d); await d.getByText('Go to coach').waitFor({ state: 'detached' }); await d.getByText('Ended questions').click(); expect(await d.getByTestId('plan').innerText()).toContain('Ended: keep your own berth');
  await a.context().setOffline(true); await again(a); await a.getByText(/may be out of date/).waitFor(); await a.context().setOffline(false);
});
test('the wake-up rings at the time that was set, and stops', async () => {
  const p = await person('sleeper@example.test'); await add(p, { pnr: '4511111111', coach: 'S9', berth: '33' }); const when = (ms: number) => p.evaluate((x) => { const t = new Date(Date.now() + x); return new Date(+t - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); }, ms); await p.getByLabel('When should it ring?').fill(await when(-120_000)); await p.getByRole('button', { name: 'Set', exact: true }).click(); await p.getByText('Choose a time that is still to come.').waitFor();
  await p.getByLabel('When should it ring?').fill(await when(3_600_000)); await p.getByRole('button', { name: 'Set', exact: true }).click(); await p.getByText(/^Set for/).waitFor(); await p.reload(); await p.getByRole('button', { name: /Train 12801/ }).click(); await p.getByText(/^Set for/).waitFor(); await p.clock.install(); await p.reload(); await p.getByRole('button', { name: /Train 12801/ }).click(); await p.getByText(/^Set for/).waitFor(); await p.clock.fastForward(3_700_000); await p.getByRole('heading', { name: /Wake up: NDLS/ }).waitFor(); await p.getByRole('button', { name: 'I am awake' }).click(); await p.getByLabel('When should it ring?').waitFor();
});
test('help, a report, and deleting everything', async () => {
  const p = await person('help@example.test', { viewport: { width: 1280, height: 800 } }); await p.getByRole('button', { name: 'Help' }).click(); await looksRight(p, 'help'); expect(await p.getByRole('link').evaluateAll((l) => l.map((x) => (x as HTMLAnchorElement).href))).toEqual(['tel:139', 'https://railmadad.indianrailways.gov.in/', 'https://railmadad.indianrailways.gov.in/', 'https://enquiry.indianrail.gov.in/']); await p.getByLabel('What happened?').fill('<img src=x onerror=alert(1)> my berth'); await p.getByRole('button', { name: 'Send report' }).click(); await p.getByText('Waiting for an answer.').waitFor(); await p.getByRole('button', { name: 'Delete everything about me' }).click(); await p.getByText('Everything about you was deleted.').waitFor(); await p.getByRole('heading', { name: 'Sign in' }).waitFor(); await looksRight(p, 'sign in');
});
