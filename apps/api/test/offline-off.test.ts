import { expect, test } from 'vitest';
import { FIVE, orders, play } from './offline-play.ts';
import { harness } from './harness.ts';

const h = harness();
test('X6: every order of accept, withdraw, revise, sync and expiry, starting without a connection', async () => {
  const all = orders(FIVE); expect(all).toHaveLength(120);
  for (const o of all) await play(h, ['OFF', ...o]);
}, 180_000);
