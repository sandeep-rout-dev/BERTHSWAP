/** Checks everything a public address needs, and names all that is missing at once. */
export interface Hosted { readonly database: string; readonly key: string; readonly brevoKey: string; readonly from: string; readonly address: string; readonly contact: string; readonly proxies: number; readonly port: number }
export function readSettings(env: Readonly<Record<string, string | undefined>>): { ok: true; value: Hosted } | { ok: false; missing: string[] } {
  const missing: string[] = [], need = (name: string, fits: (v: string) => boolean, what: string) => { const v = env[name]?.trim() ?? ''; if (!fits(v)) missing.push(`${name}: ${what}`); return v; }, mail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const value: Hosted = {
    database: need('DATABASE_URL', (v) => /^postgres(ql)?:\/\/\S+$/.test(v) && !v.includes('local-demo-only'), 'the database address, never the practice one'), key: need('REAL_KEY', (v) => /^[0-9a-f]{64}$/.test(v) && new Set(v).size > 6, '64 random characters. Make them with: npm run real:admin -- key'),
    brevoKey: need('BREVO_KEY', (v) => v.length >= 20, 'the key from Brevo'), from: need('MAIL_FROM', mail, 'the sender address that Brevo has checked'), address: need('SITE_ADDRESS', (v) => /^https:\/\/[a-z0-9.-]+$/.test(v), 'the public address, beginning with https:// and without a final slash'),
    contact: need('OWNER_CONTACT', mail, 'the e-mail address where people can reach whoever runs this'), proxies: Number(need('PROXIES', (v) => /^[1-3]$/.test(v), 'how many servers of the host stand before this one: 1, 2 or 3. See docs/TRIAL.md')), port: Number(env['PORT'] ?? 4320),
  };
  return missing.length ? { ok: false, missing } : { ok: true, value };
}
