export interface PackItem { readonly members: readonly number[]; readonly weight: number }
export interface PackBudget { readonly rounds: number; readonly maxSteps: number; readonly outOfTime: () => boolean }
export interface PackResult {
  readonly chosen: readonly number[]; readonly weight: number;
  /** No choice can weigh more than this. */
  readonly upper: number;
  readonly proven: boolean; readonly steps: number;
}
/** Prices are kept in thousandths and rounded to whole numbers, so the final proof has no rounding error. */
const UNIT = 1000;

/**
 * Chooses items that share no member, for the largest total weight. Weights are whole numbers.
 * `startPrices`, one per member, should cover every item: the prices of its members add up to at least its weight.
 */
export function pack(n: number, items: readonly PackItem[], start: readonly number[], budget: PackBudget, startPrices?: readonly number[]): PackResult {
  const count = items.length;
  const from = new Int32Array(count + 1);
  items.forEach((it, c) => { from[c + 1] = from[c]! + it.members.length; });
  const member = new Int32Array(from[count]!);
  items.forEach((it, c) => it.members.forEach((m, k) => { member[from[c]! + k] = m; }));
  const value = Float64Array.from(items, (it) => it.weight * UNIT);

  let best = [...start];
  let bestWeight = best.reduce((t, c) => t + items[c]!.weight, 0);
  const consider = (chosen: number[]) => { const w = chosen.reduce((t, c) => t + items[c]!.weight, 0); if (w > bestWeight) { best = chosen; bestWeight = w; } };

  const fill = (order: readonly number[], used: Uint8Array, chosen: number[]) => {
    next: for (const c of order) {
      for (let k = from[c]!; k < from[c + 1]!; k++) if (used[member[k]!]) continue next;
      for (let k = from[c]!; k < from[c + 1]!; k++) used[member[k]!] = 1;
      chosen.push(c);
    }
    return chosen;
  };
  const byShare = Array.from(items, (_, c) => c).sort((a, b) => items[b]!.weight / items[b]!.members.length - items[a]!.weight / items[a]!.members.length);
  consider(fill(byShare, new Uint8Array(n), []));

  /** Swaps one item in for whatever it clashes with, while that helps. */
  const replace = () => {
    const holder = new Int32Array(n).fill(-1);
    best.forEach((c) => { for (let k = from[c]!; k < from[c + 1]!; k++) holder[member[k]!] = c; });
    const chosen = new Set(best);
    let changed = false;
    for (let c = 0; c < count; c++) {
      if (chosen.has(c)) continue;
      const out = new Set<number>();
      for (let k = from[c]!; k < from[c + 1]!; k++) if (holder[member[k]!]! >= 0) out.add(holder[member[k]!]!);
      if (items[c]!.weight <= [...out].reduce((t, o) => t + items[o]!.weight, 0)) continue;
      for (const o of out) { chosen.delete(o); for (let k = from[o]!; k < from[o + 1]!; k++) holder[member[k]!] = -1; }
      chosen.add(c);
      for (let k = from[c]!; k < from[c + 1]!; k++) holder[member[k]!] = c;
      changed = true;
    }
    if (changed) { const used = new Uint8Array(n); const kept = [...chosen]; fill(kept, used, []); consider(fill(byShare, used, kept)); }
    return changed;
  };
  for (let i = 0; i < 10 && replace(); i++);

  // Put a price on each member (Lagrangian relaxation). An item is worth its weight minus its members' prices.
  // The prices plus every positive worth is a ceiling on any choice; adjusting prices lowers it.
  let price = new Float64Array(n);
  if (startPrices) price = Float64Array.from(startPrices, (p) => p * UNIT);
  else for (let c = 0; c < count; c++) for (let k = from[c]!; k < from[c + 1]!; k++) price[member[k]!] = Math.max(price[member[k]!]!, value[c]! / (from[c + 1]! - from[c]!));
  let bestPrice = price.slice();
  let lowest = Infinity;
  let pace = 1.5;
  let stuck = 0;
  const worth = new Float64Array(count);
  for (let round = 0; round < budget.rounds && !budget.outOfTime(); round++) {
    let total = 0;
    const slope = new Float64Array(n).fill(1);
    for (let r = 0; r < n; r++) total += price[r]!;
    for (let c = 0; c < count; c++) {
      let w = value[c]!;
      for (let k = from[c]!; k < from[c + 1]!; k++) w -= price[member[k]!]!;
      worth[c] = w;
      if (w > 0) { total += w; for (let k = from[c]!; k < from[c + 1]!; k++) slope[member[k]!]! -= 1; }
    }
    if (total < lowest - 0.5) { lowest = total; bestPrice = price.slice(); stuck = 0; } else if (++stuck >= 8) { pace /= 2; stuck = 0; }
    if (round % 5 === 0) {
      const good: number[] = [];
      for (let c = 0; c < count; c++) if (worth[c]! > -UNIT) good.push(c);
      const used = new Uint8Array(n);
      const chosen = fill(good.sort((a, b) => worth[b]! - worth[a]!), used, []);
      consider(fill(byShare, used, chosen));
    }
    if (lowest < (bestWeight + 1) * UNIT - n - 1) break;
    let size = 0;
    for (let r = 0; r < n; r++) { if (price[r] === 0 && slope[r]! > 0) slope[r] = 0; size += slope[r]! ** 2; }
    if (!size || pace < 1e-4) break;
    const step = (pace * (total - bestWeight * UNIT)) / size;
    price = price.map((p, r) => Math.max(0, p - step * slope[r]!));
  }

  // From here on everything is whole numbers. `cover[r]` is the most member r can add; `loss[c]` is what choosing c wastes.
  const cover = bestPrice.map((p) => Math.ceil(p));
  const extra = new Float64Array(n);
  for (let c = 0; c < count; c++) {
    let w = value[c]!;
    for (let k = from[c]!; k < from[c + 1]!; k++) w -= cover[member[k]!]!;
    if (w > 0) extra[member[from[c]!]!]! += w;
  }
  for (let r = 0; r < n; r++) cover[r]! += extra[r]!;
  const all = cover.reduce((a, b) => a + b, 0);
  const upper = Math.max(bestWeight, Math.floor(all / UNIT));
  if (upper === bestWeight) return { chosen: best, weight: bestWeight, upper, proven: true, steps: 0 };

  // Exact search. A better choice may waste at most `slack` in total, which rules out most items at once.
  let slack = all - (bestWeight + 1) * UNIT;
  const loss = new Float64Array(count);
  const options: number[][] = Array.from({ length: n }, () => []);
  for (let c = 0; c < count; c++) {
    let l = -value[c]!;
    for (let k = from[c]!; k < from[c + 1]!; k++) l += cover[member[k]!]!;
    loss[c] = l;
    if (l <= slack) for (let k = from[c]!; k < from[c + 1]!; k++) options[member[k]!]!.push(c);
  }
  for (const o of options) o.sort((a, b) => loss[a]! - loss[b]!);
  const order = Array.from({ length: n }, (_, r) => r).sort((a, b) => options[a]!.length - options[b]!.length);
  const used = new Uint8Array(n);
  const chosen: number[] = [];
  let steps = 0;
  const visit = (at: number, wasted: number): boolean => {
    while (at < n && used[order[at]!]) at++;
    if (at === n) { best = [...chosen]; bestWeight = chosen.reduce((t, c) => t + items[c]!.weight, 0); slack = all - (bestWeight + 1) * UNIT; return true; }
    const r = order[at]!;
    options: for (const c of options[r]!) {
      if (wasted + loss[c]! > slack) break;
      if (++steps > budget.maxSteps || (steps % 8192 === 0 && budget.outOfTime())) return false;
      for (let k = from[c]!; k < from[c + 1]!; k++) if (used[member[k]!]) continue options;
      for (let k = from[c]!; k < from[c + 1]!; k++) used[member[k]!] = 1;
      chosen.push(c);
      const goOn = visit(at + 1, wasted + loss[c]!);
      chosen.pop();
      for (let k = from[c]!; k < from[c + 1]!; k++) used[member[k]!] = 0;
      if (!goOn) return false;
    }
    if (wasted + cover[r]! > slack) return true;
    used[r] = 1; // r keeps their berth
    const goOn = visit(at + 1, wasted + cover[r]!);
    used[r] = 0;
    return goOn;
  };
  const finished = visit(0, 0);
  return { chosen: best, weight: bestWeight, upper: finished ? bestWeight : Math.max(bestWeight, upper), proven: finished, steps };
}
