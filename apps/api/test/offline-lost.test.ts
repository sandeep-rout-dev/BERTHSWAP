import { test } from 'vitest';
import { FIVE, orders, play } from './offline-play.ts';
import { harness } from './harness.ts';

const h = harness();
test('X6: every order of accept, withdraw, revise, sync and expiry, when answers are lost', async () => {
  for (const o of orders(FIVE)) await play(h, ['LOSE_REPLY', ...o]);
}, 180_000);
