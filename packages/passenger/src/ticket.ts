/** Reads and writes the made-up demo ticket. The file never leaves the device, and nothing in it is ever run or followed. */
export interface DemoTicket { readonly scenario: string; readonly train: string; readonly date: string; readonly from: string; readonly to: string; readonly riders: readonly { readonly reference: string; readonly berth: string }[] }
export type Sure = 'SURE' | 'CHECK';
export type Read = { readonly ok: true; readonly ticket: DemoTicket; readonly sure: Readonly<Record<'train' | 'date' | 'from' | 'to', Sure>> } | { readonly ok: false; readonly why: 'TOO_LARGE' | 'NOT_PDF' | 'LOCKED' | 'NOT_DEMO' | 'UNSUPPORTED' | 'DAMAGED' };
export const MOST_BYTES = 64 * 1024, MARK = 'BERTHSWAP DEMO TICKET - NOT A RAILWAY TICKET';

const escaped = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?');
export function writeTicket(t: DemoTicket): Uint8Array {
  const lines = [MARK, `Demo: ${t.scenario}`, `Train: ${t.train}`, `Date: ${t.date}`, `From: ${t.from}`, `To: ${t.to}`, ...t.riders.map((r) => `Rider: ${r.reference} berth ${r.berth}`)];
  const page = `BT /F1 14 Tf 40 780 Td 22 TL\n${lines.map((l) => `(${escaped(l)}) Tj T*`).join('\n')}\nET`;
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${page.length} >>\nstream\n${page}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const at = parts.map((p, i) => { const here = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return here; }), start = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
/** Anything unusual is refused rather than worked around. */
export function readTicket(bytes: Uint8Array): Read {
  if (bytes.length > MOST_BYTES) return { ok: false, why: 'TOO_LARGE' };
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  if (!s.startsWith('%PDF-1.')) return { ok: false, why: 'NOT_PDF' };
  if (/\/Encrypt\b/.test(s)) return { ok: false, why: 'LOCKED' };
  // Names can be spelled with #41 codes to hide them, and a demo ticket never needs that.
  if (/\/(?:JavaScript|JS|AA|OpenAction|Launch|EmbeddedFiles?|URI|SubmitForm|RichMedia|XObject|Filter|ObjStm|AcroForm|GoToR|Annots)\b/.test(s) || /\/[A-Za-z]*#[0-9a-fA-F]{2}/.test(s)) return { ok: false, why: 'UNSUPPORTED' };
  const lines = [...s.matchAll(/\(((?:[^\\()]|\\[\\()])*)\) Tj/g)].map((m) => m[1]!.replace(/\\([\\()])/g, '$1'));
  if (lines[0] !== MARK) return { ok: false, why: 'NOT_DEMO' };
  const one = (name: string) => { const all = lines.filter((l) => l.startsWith(`${name}: `)); return all.length === 1 ? all[0]!.slice(name.length + 2).trim() : ''; };
  const riders = lines.flatMap((l) => { const m = /^Rider: (DEMO-[A-Z0-9]{6}) berth ([A-Za-z0-9]{1,4}-\d{1,3}|none)$/.exec(l); return m ? [{ reference: m[1]!, berth: m[2]! }] : []; });
  const ticket = { scenario: one('Demo'), train: one('Train'), date: one('Date'), from: one('From'), to: one('To'), riders };
  if (!/^[0-9a-f-]{36}$/.test(ticket.scenario) || !/%%EOF\s*$/.test(s) || !riders.length || riders.length > 6 || lines.filter((l) => l.startsWith('Rider:')).length !== riders.length) return { ok: false, why: 'DAMAGED' };
  const name = (x: string): Sure => (/^[A-Za-z][A-Za-z .'-]{1,40}$/.test(x) ? 'SURE' : 'CHECK');
  return { ok: true, ticket, sure: { train: /^D\d{4}$/.test(ticket.train) ? 'SURE' : 'CHECK', date: /^\d{4}-\d{2}-\d{2}$/.test(ticket.date) && !Number.isNaN(Date.parse(ticket.date)) ? 'SURE' : 'CHECK', from: name(ticket.from), to: name(ticket.to) } };
}
