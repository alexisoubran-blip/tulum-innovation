// TIF 2027 interest list: guests and sponsors. Validation + upsert by email. No PII in errors.
import { createHash } from 'node:crypto';

export class WaitlistError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export function waitlist({ store, salt = process.env.WHALE_VOTE_SALT || 'tif' }) {
  return {
    async join(body = {}, { ip = null } = {}) {
      if (clean(body.website_hp, 50)) return { saved: true };
      const kind = body.kind === 'sponsor' ? 'sponsor' : 'guest';
      const name = clean(body.name, 80);
      if (name.length < 2) throw new WaitlistError('invalid_name');
      const email = clean(body.email, 120).toLowerCase();
      if (!EMAIL_RE.test(email)) throw new WaitlistError('invalid_email');
      const digits = String(body.phone ?? '').replace(/\D/g, '');
      if (digits && (digits.length < 8 || digits.length > 16)) throw new WaitlistError('invalid_phone');
      const row = {
        kind, name, email, phone: digits ? `+${digits}` : null,
        company: clean(body.company, 120) || null, note: clean(body.note, 600) || null,
        attended: typeof body.attended === 'boolean' ? body.attended : null,
        lang: body.lang === 'en' ? 'en' : 'es', source: clean(body.source, 60) || 'home',
        ip_hash: ip ? createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 24) : null,
        updated_at: new Date().toISOString(),
      };
      await store.upsertWaitlist2027(row);
      return { saved: true, kind };
    },
    async list() {
      const rows = await store.listWaitlist2027();
      return { total: rows.length, guests: rows.filter((r) => r.kind === 'guest').length, sponsors: rows.filter((r) => r.kind === 'sponsor').length,
        rows: rows.map(({ ip_hash, ...r }) => r) };
    },
  };
}
