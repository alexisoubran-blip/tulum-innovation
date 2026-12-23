// TIF 2027 open calls (convocatorias). Validation + upsert by (kind, email). No PII in errors.
import { createHash } from 'node:crypto';

export const APPLICATION_KINDS = ['speaker', 'sponsor', 'partner', 'media', 'ambassador', 'volunteer', 'music', 'wellness', 'whale-tank', 'mentor-investor'];
export class ApplicationError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const ORG_REQUIRED = new Set(['sponsor', 'partner', 'media', 'whale-tank']);

export function applications({ store, salt = process.env.WHALE_VOTE_SALT || 'tif' }) {
  return {
    async submit(body = {}, { ip = null } = {}) {
      if (clean(body.website_hp, 50)) return { saved: true };
      const kind = String(body.kind || '');
      if (!APPLICATION_KINDS.includes(kind)) throw new ApplicationError('invalid_kind');
      const name = clean(body.name, 80);
      if (name.length < 2) throw new ApplicationError('invalid_name');
      const email = clean(body.email, 120).toLowerCase();
      if (!EMAIL_RE.test(email)) throw new ApplicationError('invalid_email');
      const digits = String(body.phone ?? '').replace(/\D/g, '');
      if (digits && (digits.length < 8 || digits.length > 16)) throw new ApplicationError('invalid_phone');
      const org = clean(body.org, 120);
      if (ORG_REQUIRED.has(kind) && org.length < 2) throw new ApplicationError('invalid_org');
      let link = clean(body.link, 300);
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      if (link && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(link)) throw new ApplicationError('invalid_link');
      const row = {
        kind, name, email, phone: digits ? `+${digits}` : null, org: org || null,
        country: clean(body.country, 60) || null, link: link || null,
        detail: clean(body.detail, 200) || null, message: clean(body.message, 1200) || null,
        lang: body.lang === 'en' ? 'en' : 'es', source: clean(body.source, 60) || 'convocatorias',
        ip_hash: ip ? createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 24) : null,
        updated_at: new Date().toISOString(),
      };
      // Fields left empty on a re-submission keep their earlier value.
      for (const k of Object.keys(row)) if (row[k] == null) delete row[k];
      await store.upsertApplication2027(row);
      return { saved: true, kind };
    },
    async list() {
      const rows = (await store.listApplications2027()).map(({ ip_hash, ...r }) => r);
      const byKind = Object.fromEntries(APPLICATION_KINDS.map((k) => [k, rows.filter((r) => r.kind === k).length]));
      return { total: rows.length, byKind, rows };
    },
  };
}
