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
  return { store, checkout: createCheckout({ store, blokko, env }) };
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
  assert.deepEqual([...PARTNER_ACTIONS].sort(), ['partner-create-seller', 'partner-me']);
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
