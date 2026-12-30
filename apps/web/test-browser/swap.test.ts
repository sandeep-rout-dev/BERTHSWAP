import { expect, test } from 'vitest';
import { approve, ask, button, en, go, hi, join, tabTo, world } from './browser.ts';

const w = world();
test('D01 and D16: two browsers complete a swap, one by mouse in English, one by keyboard only in Hindi with large text', async () => {
  const d = await w.demo({ case: 'D01' });
  const asha = await w.open({ path: d.link('asha'), permissions: [] }), dev = await w.open({ path: d.link('dev'), viewport: { width: 360, height: 740 }, look: { lang: 'hi', size: 'largest' } });
  await join(asha);
  await join(dev, 'hi');
  expect(await dev.evaluate(() => document.documentElement.lang)).toBe('hi');
  const seats = async () => [await asha.getByTestId('ticket').innerText(), await asha.getByTestId('agreed').innerText()];
  const [ticket, before] = await seats();
  expect(ticket).toContain(en('berthN', { n: 1 })); expect(before).toContain(en('berthN', { n: 1 }));

  // Each asks for the other's type of berth.
  await ask(asha, [en('MIDDLE')]);
  await tabTo(dev, new RegExp(`^${hi('find')}`)); await dev.keyboard.press('Enter');
  await dev.getByRole('heading', { name: hi('find'), level: 1 }).waitFor();
  await tabTo(dev, hi('LOWER')); await dev.keyboard.press('Space');
  await tabTo(dev, hi('publish')); await dev.keyboard.press('Enter');
  await dev.getByText(hi('ACTIVE')).first().waitFor();

  // Both see the same stretch and the same berths.
  await go(asha, en('requests'));
  await asha.getByRole('heading', { name: en('compare') }).waitFor();
  await tabTo(dev, new RegExp(`^${hi('requests')}`)); await dev.keyboard.press('Enter');
  await dev.getByRole('heading', { name: hi('compare') }).waitFor();
  const cells = (p: typeof asha) => p.getByTestId('compare').innerText();
  for (const t of [await cells(asha), await cells(dev)]) { expect(t).toContain('Station A'); expect(t).toContain('Station E'); expect(t).toMatch(/1[^]*2|2[^]*1/); }
  expect(await cells(asha)).not.toMatch(/dev/i);

  // One yes changes nothing.
  await button(asha, en('accept')).click();
  await button(asha, en('yesAccept')).click();
  await asha.getByText(en('waitOthers')).waitFor();
  await go(asha, en('journey')); expect(await seats()).toEqual([ticket, before]); await go(asha, en('requests'));
  await tabTo(dev, hi('accept')); await dev.keyboard.press('Enter');
  await dev.getByRole('dialog').getByText(hi('sureAccept')).waitFor();
  await tabTo(dev, hi('yesAccept')); await dev.keyboard.press('Enter');
  await dev.getByText(hi('waitReview')).waitFor();

  await approve(w, d);
  await button(asha, en('imReady')).click();
  await asha.getByText(en('readyWait')).waitFor();
  await dev.getByRole('button', { name: hi('imReady') }).waitFor();
  await tabTo(dev, hi('imReady')); await dev.keyboard.press('Enter');

  // Both are shown the same words, and never asked for a ticket, a location or a camera.
  const words = async (p: typeof asha) => p.getByTestId('phrase').innerText();
  await asha.getByTestId('phrase').waitFor(); await dev.getByTestId('phrase').waitFor();
  expect(await words(asha)).toBe(await words(dev));
  await go(asha, en('journey'));
  const [ticketAfter, agreedAfter] = await seats();
  expect(ticketAfter).toBe(ticket);
  expect(agreedAfter).toContain(en('berthN', { n: 2 })); expect(agreedAfter).toContain(en('agreedOther')); expect(before).toContain(en('agreedSame'));
  await go(asha, en('requests'));
  await button(asha, en('moved')).click();
  await asha.getByText(en('reportMOVED')).waitFor();
  await tabTo(dev, hi('moved')); await dev.keyboard.press('Enter');
  await dev.getByRole('heading', { name: hi('completedTitle') }).waitFor();
  await asha.getByRole('heading', { name: en('completedTitle') }).waitFor();
}, 120_000);
