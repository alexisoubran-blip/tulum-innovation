import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCheckout } from '../lib/ticketing/checkout.mjs';
import { createMemoryStore } from '../lib/ticketing/memory-store.mjs';
import { LGM_BANK_ENV } from '../lib/ticketing/bank-account.mjs';
import { resolveRole, partnerKeyHash, newPartnerKey, PARTNER_ACTIONS } from '../lib/ticketing/admin-auth.mjs';

const env = { ORDER_TOKEN_SECRET: 'x'.repeat(40), BREVO_API_KEY: 'brevo-test', ...LGM_BANK_ENV };
const passes = [{ id: 'general-access', name: 'General Access', price_usd: '200.00' }];
const promoCodes = [
  { code: 'ANA10', speaker_name: 'Ana', tier: 'Comunidad', commission_pct: 25, owner: 'shivan', phone: '+529841112233' },
  { code: 'LUIS10', speaker_name: 'Luis', tier: 'Comunidad', commission_pct: 25, owner: 'narayani', phone: '+529840000000' },
  { code: 'RON10', speaker_name: 'Ron', tier: 'B' },
];
const setup = () => {
  const store = createMemoryStore({ passes, promoCodes });
  const blokko = { getPaymentMethods: async () => [] };
  return { store, checkout: createCheckout({ salesClosedAt: Infinity, store, blokko, env }) };
};
const req = (token) => new Request('https://x.test/api', { headers: { authorization: `Bearer ${token}` } });

test('partner keys: hashed lookup, revocation, admin token still wins', async () => {
  process.env.TICKETING_ADMIN_TOKEN = 'a'.repeat(32); process.env.TICKETING_VIEW_TOKEN = 'v'.repeat(32);
  const { store, checkout } = setup();
  const key = newPartnerKey();
  assert.match(key, /^tifp_[A-Za-z0-9_-]{32}$/);
  const p = await checkout.adminCreatePartner({ name: 'Shivan', scope: 'own', tokenHash: partnerKeyHash(key) });
  assert.equal(p.slug, 'shivan');
  assert.deepEqual(await resolveRole(req(key), store), { role: 'partner', partner: { slug: 'shivan', name: 'Shivan', scope: 'own' } });
  assert.deepEqual(await resolveRole(req('a'.repeat(32)), store), { role: 'admin' });
  assert.deepEqual(await resolveRole(req(newPartnerKey()), store), { error: 'wrong_token' });
  await checkout.adminUpdatePartner({ slug: 'shivan', active: false });
  assert.deepEqual(await resolveRole(req(key), store), { error: 'wrong_token' });
  // A new link revives access and kills the old key.
  const key2 = newPartnerKey();
  await checkout.adminUpdatePartner({ slug: 'shivan', tokenHash: partnerKeyHash(key2) });
  assert.equal((await resolveRole(req(key2), store)).role, 'partner');
  assert.deepEqual(await resolveRole(req(key), store), { error: 'wrong_token' });
  assert.deepEqual([...PARTNER_ACTIONS].sort(), ['partner-create-seller', 'partner-me', 'partner-set-vip']);
});

test('partner scope: own team only, no bank or buyer data; "all" sees the whole community', async () => {
  const { store, checkout } = setup();
  await store.createPartner({ slug: 'shivan', name: 'Shivan', scope: 'own', token_hash: 'a'.repeat(64) });
  const own = await checkout.partnerView({ slug: 'shivan', name: 'Shivan', scope: 'own' });
  assert.deepEqual(own.sellers.map((s) => s.code), ['ANA10']);
  assert.equal(own.sellers[0].phone, '+529841112233');
  assert.ok(!('payout' in own.sellers[0]) && !('email' in own.sellers[0]));
  const all = await checkout.partnerView({ slug: 'tere', name: 'Tere', scope: 'all' });
  assert.deepEqual(all.sellers.map((s) => s.code).sort(), ['ANA10', 'LUIS10']);   // speakers (tier B) stay out
  // New links from the panel belong to the partner and get the standard commission.
  const made = await checkout.partnerCreateSeller({ slug: 'shivan', name: 'Shivan', scope: 'own' }, { name: 'María', code: 'maria10', commissionPct: 50 });
  assert.equal(made.code, 'MARIA10');
  const row = await store.getPromoCode('MARIA10');
  assert.equal(row.owner, 'shivan');
  assert.equal(Number(row.commission_pct), 25);
  assert.deepEqual((await checkout.partnerView({ slug: 'shivan', name: 'Shivan', scope: 'own' })).sellers.map((s) => s.code).sort(), ['ANA10', 'MARIA10']);
  // Admin can move an affiliate between partners.
  await checkout.setSellerOwner({ code: 'LUIS10', owner: 'shivan' });
  assert.equal((await store.getPromoCode('LUIS10')).owner, 'shivan');
  await assert.rejects(checkout.setSellerOwner({ code: 'LUIS10', owner: 'nobody' }), /partner_not_found/);
});

test('partner VIP network: VIP with /vende/CODE team link, team sign-ups show in the panel, scoped VIP switch', async () => {
  const { store, checkout } = setup();
  const shivan = { slug: 'shivan', name: 'Shivan', scope: 'own' };
  const vip = await checkout.partnerCreateSeller(shivan, { name: 'Tulum Unido', code: 'tulumunido', vip: true });
  assert.equal(vip.vip, true);
  assert.match(vip.teamUrl, /\/vende\/TULUMUNIDO$/);
  // Someone signs up from the VIP team link (no owner): they appear in Shivan's panel, under the VIP.
  await store.createPromoCode({ code: 'PEDRO10', speaker_name: 'Pedro', tier: 'Comunidad', commission_pct: 25, active: true, recruited_by: 'TULUMUNIDO' });
  // Panel can also add an ambassador straight into the VIP's team.
  const direct = await checkout.partnerCreateSeller(shivan, { name: 'Sofía', code: 'sofia10', recruiter: 'tulumunido' });
  assert.equal((await store.getPromoCode(direct.code)).recruited_by, 'TULUMUNIDO');
  const view = await checkout.partnerView(shivan);
  const byCode = new Map(view.sellers.map((s) => [s.code, s]));
  assert.ok(byCode.has('PEDRO10') && byCode.has('SOFIA10') && byCode.has('ANA10'));
  assert.equal(byCode.get('TULUMUNIDO').teamSize, 2);
  assert.equal(byCode.get('PEDRO10').recruiterName, 'Tulum Unido');
  assert.equal(byCode.get('PEDRO10').phone, null);                 // not created by the partner → no phone
  assert.equal(view.totals.vips, 1);
  assert.ok(!byCode.has('LUIS10'));
  // Recruiter must be a VIP the partner manages.
  await checkout.adminCreateSeller({ name: 'Otro VIP', code: 'otrovip', vip: true, owner: 'narayani' });
  await assert.rejects(checkout.partnerCreateSeller(shivan, { name: 'X', code: 'xx10', recruiter: 'OTROVIP' }), /recruiter_not_found/);
  // VIP switch only on own codes.
  assert.equal((await checkout.partnerSetVip(shivan, { code: 'ANA10', vip: true })).vip, true);
  await assert.rejects(checkout.partnerSetVip(shivan, { code: 'LUIS10', vip: true }), /not_allowed/);
  await assert.rejects(checkout.partnerSetVip(shivan, { code: 'PEDRO10', vip: true }), /not_allowed/);
});

test('partner brief: only known pages, cleans answers, emails the team, admin reads it', async () => {
  const sent = [];
  const store = createMemoryStore({ passes, promoCodes });
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko: { getPaymentMethods: async () => [] }, env, sendEmail: async (m) => { sent.push(m); return { sent: true }; } });
  await assert.rejects(checkout.savePartnerBrief({ slug: 'nope', answers: { a: 'x', b: 'y' } }), /invalid_brief/);
  await assert.rejects(checkout.savePartnerBrief({ slug: 'la-fortaleza-del-tigre', answers: { origin: '  ' } }), /brief_empty/);
  const r = await checkout.savePartnerBrief({ slug: 'la-fortaleza-del-tigre', answers: { origin: 'Una historia', talk_topics: ['fractional', 'nature'], 'bad key!': 'x', offer: 'y'.repeat(5000) } });
  assert.deepEqual(r, { saved: true, answers: 3 });
  const { briefs } = await checkout.adminPartnerBriefs();
  assert.equal(briefs[0].page, 'La Fortaleza del Tigre');
  assert.equal(briefs[0].answers.talk_topics, 'fractional, nature');
  assert.equal(briefs[0].answers.offer.length, 3000);
  assert.ok(!('bad key!' in briefs[0].answers));
  assert.deepEqual(sent.map((m) => m.to), ['innovation@likegroup.io', 'alexis@minimalist.mx']);
  assert.ok(!sent[0].text.includes('Una historia'));   // the email only points to the admin
});

test('terminal VA request: saved as a brief, team email carries the details, honeypot is silent', async () => {
  const sent = [];
  const store = createMemoryStore({ passes, promoCodes });
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko: { getPaymentMethods: async () => [] }, env, sendEmail: async (m) => { sent.push(m); return { sent: true }; } });
  assert.deepEqual(await checkout.savePartnerBrief({ slug: 'terminal-va', answers: { business: 'Bot', website_hp: 'x' } }), { saved: true, answers: 0 });
  assert.equal(sent.length, 0);
  const r = await checkout.savePartnerBrief({ slug: 'terminal-va', answers: { business: 'Taquería <Luna>', name: 'Ana', email: 'ana@luna.mx', whatsapp: '+52 984 000 0000', terminals: '2' } });
  assert.equal(r.saved, true);
  assert.deepEqual(sent.map((m) => m.to), ['innovation@likegroup.io', 'alexis@minimalist.mx']);
  assert.match(sent[0].subject, /terminal VA · Taquería Luna/);
  assert.ok(sent[0].text.includes('ana@luna.mx'));
  const { briefs } = await checkout.adminPartnerBriefs();
  assert.equal(briefs[0].page, 'Solicitud de terminal VA');
});
