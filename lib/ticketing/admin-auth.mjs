// Admin roles.
//   TICKETING_ADMIN_TOKEN → "admin": every action.
//   TICKETING_VIEW_TOKEN  → "view": read-only (sales, sellers, speakers, overview) with buyer contact and
//                           tax data masked, so it is safe to hand to a teammate or paste into an AI assistant.
//   partner key           → "partner": the /socios panel (their affiliates, new affiliate links). Personal keys
//                           live hashed in partner_access; nothing else in the admin is reachable with them.
import { timingSafeEqual, createHash, randomBytes } from 'node:crypto';

export const VIEW_ACTIONS = new Set(['sales', 'speakers', 'sellers', 'overview']);
export const PARTNER_ACTIONS = new Set(['partner-me', 'partner-create-seller', 'partner-set-vip']);

export const partnerKeyHash = (key) => createHash('sha256').update(String(key)).digest('hex');
export const newPartnerKey = () => `tifp_${randomBytes(24).toString('base64url')}`;

// adminRole plus personal partner keys (looked up by hash in the store). Returns { role, partner? } or { error }.
export async function resolveRole(request, store) {
  const base = adminRole(request);
  if (base.role || base.error !== 'wrong_token') return base;
  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!/^tifp_[A-Za-z0-9_-]{32}$/.test(given) || !store?.getPartnerByHash) return base;
  const partner = await store.getPartnerByHash(partnerKeyHash(given)).catch(() => null);
  if (!partner || !partner.active) return { error: 'wrong_token' };
  return { role: 'partner', partner: { slug: partner.slug, name: partner.name, scope: ['all', 'whale'].includes(partner.scope) ? partner.scope : 'own' } };
}

const same = (a, b) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

// Returns { role } when authorized, otherwise { error } (never the token itself).
export function adminRole(request, { allowQuery = false } = {}) {
  const admin = (process.env.TICKETING_ADMIN_TOKEN || '').trim();
  const view = (process.env.TICKETING_VIEW_TOKEN || '').trim();
  let given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!given && allowQuery) given = (new URL(request.url).searchParams.get('key') || '').trim();
  if (admin.length < 16) return { error: 'admin_token_not_configured_on_server' };
  if (!given) return { error: 'missing_token' };
  if (same(admin, given)) return { role: 'admin' };
  if (view.length >= 16 && same(view, given)) return { role: 'view' };
  return { error: 'wrong_token' };
}

const maskEmail = (v) => String(v).replace(/^(.)([^@]*)(@.+)$/, (_, a, b, c) => `${a}***${c}`);
const maskPhone = (v) => { const d = String(v).replace(/\D/g, ''); return d ? `•••${d.slice(-3)}` : v; };
const DROP = /^(abroadDetails|abroad_details|rfc|taxId|tax_id|razonSocial|razon_social|regime|regimen|cfdiUse|uso_cfdi|street|address|businessAddress|postalCode|postal_code|zip|ip|ipAddress|ip_address|userAgent|user_agent)$/i;

// Deep copy with personal contact/tax data masked (for the "view" role).
export function maskPersonal(value, key = '') {
  if (Array.isArray(value)) return value.map((v) => maskPersonal(v, key));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) { if (DROP.test(k)) { if (v != null) out[k] = '•••'; continue; } out[k] = maskPersonal(v, k); }
    return out;
  }
  if (typeof value === 'string' && value) {
    if (/email/i.test(key)) return maskEmail(value);
    if (/phone|tel|whatsapp/i.test(key)) return maskPhone(value);
    if (/clabe/i.test(key)) return `••••${value.replace(/\D/g, '').slice(-4)}`;
  }
  return value;
}
