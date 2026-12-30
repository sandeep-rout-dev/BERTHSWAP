import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';
import { afterAll, beforeAll, expect, vi } from 'vitest';
import { harness, type H } from '../../api/test/harness.ts';
import { sayIn, type Lang } from '@berthswap/passenger';

export interface World { h: H; url: string; browser: Browser; problems: string[]; open(options?: BrowserContextOptions & { path?: string; look?: object; /** Another address to open, such as the phone app's test build. */ base?: string }): Promise<Page>; demo(input: object): Promise<DemoInfo> }
export interface DemoInfo { scenario: string; staff: Record<string, string>; riders: { label: string; reference: string; code: string }[]; link(label: string): string }

/** A real server, a real browser, and a list of anything that went wrong on any page. */
export function world(): World {
  // Several browsers share one computer here, so slow is fine and stuck is not.
  vi.setConfig({ testTimeout: 90_000 });
  const h = harness(), w = { h, problems: [] as string[] } as World;
  beforeAll(async () => {
    w.url = await h.app.listen({ host: '127.0.0.1', port: 0 });
    w.browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
  });
  afterAll(async () => { await w.browser?.close(); expect(w.problems).toEqual([]); });
  w.open = async ({ path = '/', look, base = w.url, ...options } = {}) => {
    const c = await w.browser.newContext(options);
    if (look) await c.addInitScript((l) => { if (!localStorage.getItem('berthswap-look')) localStorage.setItem('berthswap-look', l); }, JSON.stringify(look));
    const page = await c.newPage();
    page.on('pageerror', (e) => w.problems.push(`error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET|net::/.test(m.text())) w.problems.push(`console: ${m.text()}`); });
    page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) w.problems.push(`outside request: ${r.url()}`); });
    page.setDefaultTimeout(15_000);
    await page.goto(base + path);
    return page;
  };
  w.demo = async (input) => { const { body } = await h.call(null, 'POST', '/demo/sessions', input); return { ...body, link: (label: string) => { const r = body.riders.find((x: { label: string }) => x.label === label)!; return `/#/join/${body.scenario}/${r.reference}/${r.code}`; } }; };
  return w;
}
export const en = sayIn('en'), hi = sayIn('hi');
export const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
/** From a demo link to the journey screen. */
export async function join(p: Page, lang: Lang = 'en', { shared = false } = {}) {
  const say = sayIn(lang);
  await button(p, say('continue')).click();
  const message = await p.getByTestId('practice-message').innerText();
  await p.getByLabel(say('otpCode')).fill(/\d{6}/.exec(message)![0]);
  if (shared) await p.getByLabel(say('sharedPhone')).check();
  await button(p, say('openJourney')).click();
  await p.getByRole('heading', { name: say('onTicket') }).waitFor();
}
export const go = (p: Page, name: string) => p.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click();
/** Asks for berth types with the quick form. */
export async function ask(p: Page, kinds: string[]) { await go(p, en('find')); for (const k of kinds) await p.getByLabel(k, { exact: true }).check(); await button(p, en('publish')).click(); await p.getByText(en('ACTIVE')).first().waitFor(); }
/** Presses Tab until the wanted thing has the focus, as a keyboard user must. */
export async function tabTo(p: Page, name: string | RegExp, most = 90) {
  for (let i = 0; i < most; i++) {
    await p.keyboard.press('Tab');
    const now = await p.evaluate(() => { const e = document.activeElement as HTMLElement | null; return e ? (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.innerText ?? e.innerText ?? '').trim() : ''; });
    if (typeof name === 'string' ? now === name : name.test(now)) return;
  }
  throw new Error(`The keyboard never reached "${name}"`);
}
export const approve = async (w: World, d: DemoInfo) => {
  const reviewer = w.h.person('reviewer', d.staff['reviewer']!), [p] = (await reviewer.get('/reviews')).body.queue;
  const r = await reviewer.send('POST', `/reviews/${p.id}/decision`, { version: p.version, planDigest: p.digest, decision: 'APPROVE', reason: 'Checked in the browser test' });
  expect(r.status).toBe(200);
};

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
/** Asks the standard accessibility checker what is wrong. Empty is good. */
export const faults = async (p: Page, where: string) => { await p.evaluate(axe); return p.evaluate(async (where) => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map((v: any) => `${where}: ${v.id} on ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`), where); };
export const sideways = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
