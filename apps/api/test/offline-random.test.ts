import { test } from 'vitest';
import { play, type Act } from './offline-play.ts';
import { harness } from './harness.ts';

const h = harness();
test('X6: long random journeys through a bad connection', async () => {
  const pool: Act[] = ['accept', 'accept', 'withdraw', 'decline', 'sync', 'sync', 'revise', 'reopen', 'GOOD', 'OFF', 'LOSE_REPLY', 'TWICE'];
  for (let k = 0; k < 60; k++) await play(h, Array.from({ length: 12 }, () => pool[Math.floor(Math.random() * pool.length)]!));
}, 180_000);
