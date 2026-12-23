// POST /api/blokko/admin — admin actions for the Blokko integration (used by /admin/blokko).
// Requires Authorization: Bearer {TICKETING_ADMIN_TOKEN}, or {TICKETING_VIEW_TOKEN} for read-only actions
// (sales, speakers, sellers, overview) with buyer contact and tax data masked.
//   { action: "methods" }                                 → payment methods for our merchant
//   { action: "register-webhook" }                        → points Blokko at our production webhook
//   { action: "init-terminal" }                           → POST /v2/pos/initialization with our serial (virtual, type E)
//   { action: "test-intent", amount?, paymentMethodId? }  → a test QR in MXN (production capped at 50 MXN)
//   { action: "status", merchantTransactionId }           → payment status of a test
//   { action: "sales", from?, to? }                    → every order (retroactive) with buyer and payment data
//   { action: "speakers" }                            → Speaker Challenge per code: tickets, % goal, revenue, courtesies
//   { action: "sellers" } · "seller-create" · "seller-commission" · "seller-payout" → seller control (/admin/vendedores)
//   { action: "promo-toggle", code, active }         → turns a speaker code on or off
//   { action: "blokko-payment", attemptId }           → what Blokko reports for one paid attempt (coin, amounts)
//   { action: "overview" }                                → SPEI transfers and recent payment attempts (with errors)
//   { action: "confirm-transfer", reference }             → marks a SPEI order paid and issues its tickets
//   { action: "card-test", scenario }                     → sandbox-only BlissCore charge with a test card
//   { action: "resolve-card", attemptId, charged, reference? } → settles an 'unconfirmed' card attempt
//   { action: "partner-briefs" } → answers from the private partner pages (admin only)
//   { action: "whale" } · "whale-startup-save" · "whale-void" → Whale Tank public vote: ranking, voters, startups (admin only)
//   { action: "partners" } · "partner-create" · "partner-update" · "partner-rotate" · "seller-owner" → partner access (admin only)
// Partner keys (/socios) only reach: { action: "partner-me" }, { action: "partner-create-seller", name, phone?, email?, code?, vip?, recruiter? }
// and { action: "partner-set-vip", code, vip } (only on codes they manage).

import { randomUUID } from 'node:crypto';
import { resolveRole, VIEW_ACTIONS, PARTNER_ACTIONS, maskPersonal, newPartnerKey, partnerKeyHash } from '../../lib/ticketing/admin-auth.mjs';
import { getStore } from '../../lib/ticketing/store.mjs';
import { configFromEnv, createClient, SANDBOX_URL, BlokkoError } from '../../lib/ticketing/blokko.mjs';
import { getCheckout } from '../../lib/ticketing/runtime.mjs';
import { CheckoutError } from '../../lib/ticketing/checkout.mjs';
import { getWhaleVote } from '../../lib/ticketing/whale-runtime.mjs';
import { WhaleVoteError } from '../../lib/ticketing/whale-vote.mjs';
import { configFromEnv as cardsConfig, createClient as createCardsClient } from '../../lib/ticketing/blisscore.mjs';

// BlissCore sandbox test cards (guide, page 5). Never used against production.
const TEST_CARDS = {
  approved: '4111111111111111',
  mastercard: '5555555555554444',
  insufficient: '4111111111111112',
  declined: '4111111111111113',
  processor: '5555555555554445',
};

const WEBHOOK_URL = 'https://www.tuluminnovationfest.com/api/webhooks/blokko';

const json = (status, body) => new Response(JSON.stringify(body, null, 2), {
  status,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
});

export async function POST(request) {
  const auth = await resolveRole(request, await getStore().catch(() => null));
  if (auth.error) return json(401, { ok: false, error: 'unauthorized', reason: auth.error });
  let body = {};
  try { body = await request.json(); } catch { return json(400, { ok: false, error: 'invalid_json' }); }
  if (auth.role === 'partner' && auth.partner.scope === 'whale') {
    if (body.action !== 'whale-results') return json(403, { ok: false, error: 'not_allowed', role: 'whale' });
    try {
      const w = await (await getWhaleVote()).adminWhale();
      const { votes, startups, ...rest } = w; // no public voter contacts
      return json(200, { ok: true, role: 'whale', name: auth.partner.name, ...rest,
        jury: { ...w.jury, votes: w.jury.votes.map(({ email, phone, ...v }) => v) } });
    } catch { return json(500, { ok: false, error: 'server_error' }); }
  }
  if (body.action === 'applications-2027' && auth.role === 'admin') {
    const { applications } = await import('../../lib/ticketing/applications.mjs');
    return json(200, { ok: true, ...(await applications({ store: await getStore() }).list()) });
  }
  if (body.action === 'waitlist-2027' && auth.role === 'admin') {
    const { waitlist } = await import('../../lib/ticketing/waitlist.mjs');
    const { getStore } = await import('../../lib/ticketing/store.mjs');
    return json(200, { ok: true, ...(await waitlist({ store: await getStore() }).list()) });
  }
  if (body.action === 'whale-results' && auth.role === 'admin') {
    const w = await (await getWhaleVote()).adminWhale();
    const { votes, startups, ...rest } = w;
    return json(200, { ok: true, role: 'admin', ...rest, jury: { ...w.jury, votes: w.jury.votes.map(({ email, phone, ...v }) => v) } });
  }
  if (auth.role === 'partner') {
    if (!PARTNER_ACTIONS.has(body.action)) return json(403, { ok: false, error: 'not_allowed', role: 'partner' });
    return runPartner(body, auth.partner);
  }
  if (PARTNER_ACTIONS.has(body.action)) return json(400, { ok: false, error: 'partner_only_action' });
  if (auth.role === 'view') {
    if (!VIEW_ACTIONS.has(body.action)) return json(403, { ok: false, error: 'read_only', role: 'view' });
    const res = await run(body, auth);
    const data = await res.json();
    return json(res.status, { ...maskPersonal(data), role: 'view' });
  }
  return run(body, auth);
}

// The /socios panel: partner-scoped data and new affiliate links. Nothing else.
async function runPartner(body, partner) {
  try {
    const checkout = await getCheckout();
    if (body.action === 'partner-create-seller') {
      return json(200, { ok: true, ...(await checkout.partnerCreateSeller(partner, { name: body.name, code: body.code, email: body.email, phone: body.phone, vip: body.vip === true, recruiter: body.recruiter })) });
    }
    if (body.action === 'partner-set-vip') {
      return json(200, { ok: true, ...(await checkout.partnerSetVip(partner, { code: body.code, vip: body.vip === true })) });
    }
    (await getStore()).updatePartner(partner.slug, { last_seen_at: new Date().toISOString() }).catch(() => {});
    return json(200, { ok: true, role: 'partner', ...(await checkout.partnerView(partner)) });
  } catch (error) {
    if (error instanceof CheckoutError) return json(error.status, { ok: false, error: error.code });
    return json(500, { ok: false, error: 'server_error' });
  }
}

async function run(body, auth) {

  const config = configFromEnv();
  const sandbox = config.baseUrl === SANDBOX_URL;
  const client = createClient(config);
  try {
    switch (body.action) {
      case 'methods':
        return json(200, { ok: true, environment: sandbox ? 'sandbox' : 'production', paymentMethods: await client.getPaymentMethods() });
      case 'init-terminal':
        if (!config.terminalSerial) return json(400, { ok: false, error: 'missing_BLOKKO_TERMINAL_SERIAL' });
        return json(200, { ok: true, response: await client.initTerminal({ serial: config.terminalSerial, type: 'E' }) });
      case 'register-webhook':
        return json(200, { ok: true, callbackUrl: WEBHOOK_URL, response: await client.setWebhook(WEBHOOK_URL) });
      case 'test-intent': {
        if (!body.paymentMethodId) return json(400, { ok: false, error: 'choose_a_payment_method' });
        const amount = Number(body.amount ?? 10);
        // Blokko tests in production with real funds in their test wallets: keep those tiny.
        if (!(amount > 0 && amount <= (sandbox ? 1000 : 50))) return json(400, { ok: false, error: 'amount_out_of_range', max: sandbox ? 1000 : 50 });
        const merchantTransactionId = randomUUID();
        const response = await client.createPaymentIntent({
          merchantTransactionId,
          merchantReference: sandbox ? 'tif-sandbox-test' : 'tif-production-test',
          amount: amount.toFixed(2),
          paymentMethodId: String(body.paymentMethodId),
        });
        return json(200, { ok: true, merchantTransactionId, response });
      }
      case 'speakers':
        return json(200, { ok: true, speakers: await (await getCheckout()).adminSpeakers() });
      case 'sellers':
        return json(200, { ok: true, ...(await (await getCheckout()).adminSellers()) });
      case 'seller-create':
        return json(200, { ok: true, ...(await (await getCheckout()).adminCreateSeller(body)) });
      case 'seller-commission':
        return json(200, { ok: true, ...(await (await getCheckout()).setCommission(body)) });
      case 'seller-payout':
        return json(200, { ok: true, ...(await (await getCheckout()).recordPayout(body)) });
      case 'seller-vip':
        return json(200, { ok: true, ...(await (await getCheckout()).setVip({ code: body.code, vip: body.vip })) });
      case 'seller-recruiter':
        return json(200, { ok: true, ...(await (await getCheckout()).setRecruiter({ code: body.code, recruiter: body.recruiter })) });
      case 'promo-toggle':
        return json(200, { ok: true, ...(await (await getCheckout()).setPromoActive({ code: body.code, active: body.active })) });
      case 'whale':
        return json(200, { ok: true, ...(await (await getWhaleVote()).adminWhale()) });
      case 'whale-startup-save':
        return json(200, { ok: true, ...(await (await getWhaleVote()).adminWhaleStartupSave(body)) });
      case 'whale-void':
        return json(200, { ok: true, ...(await (await getWhaleVote()).adminWhaleVoid({ id: body.id, voided: body.voided })) });
      case 'partner-briefs':
        return json(200, { ok: true, ...(await (await getCheckout()).adminPartnerBriefs()) });
      case 'partners':
        return json(200, { ok: true, ...(await (await getCheckout()).adminPartners()) });
      case 'partner-create': {
        // The personal key is shown once to the admin (in their own browser) and stored only as a hash.
        const key = newPartnerKey();
        const p = await (await getCheckout()).adminCreatePartner({ name: body.name, scope: body.scope, tokenHash: partnerKeyHash(key) });
        return json(200, { ok: true, ...p, accessUrl: `https://www.tuluminnovationfest.com/socios#k=${key}` });
      }
      case 'partner-rotate': {
        const key = newPartnerKey();
        const p = await (await getCheckout()).adminUpdatePartner({ slug: body.slug, tokenHash: partnerKeyHash(key) });
        return json(200, { ok: true, ...p, accessUrl: `https://www.tuluminnovationfest.com/socios#k=${key}` });
      }
      case 'partner-update':
        return json(200, { ok: true, ...(await (await getCheckout()).adminUpdatePartner({ slug: body.slug, scope: body.scope, active: body.active })) });
      case 'seller-owner':
        return json(200, { ok: true, ...(await (await getCheckout()).setSellerOwner({ code: body.code, owner: body.owner })) });
      case 'sales':
        return json(200, { ok: true, sales: await (await getCheckout()).adminSales({ from: body.from, to: body.to }) });
      case 'blokko-payment': {
        if (!/^[0-9a-f-]{36}$/i.test(String(body.attemptId || ''))) return json(400, { ok: false, error: 'invalid_attempt' });
        const r = await client.getPaymentByMerchantTransactionId(String(body.attemptId));
        // Only payment facts; never keys or signatures.
        const { qrContent, qrUrl, ...payment } = r || {};
        return json(200, { ok: true, payment });
      }
      case 'status':
        if (!body.merchantTransactionId) return json(400, { ok: false, error: 'missing_merchantTransactionId' });
        return json(200, { ok: true, response: await client.getPaymentByMerchantTransactionId(String(body.merchantTransactionId)) });
      case 'overview':
        return json(200, { ok: true, ...(await (await getCheckout()).adminOverview()) });
      case 'card-test': {
        const cfg = cardsConfig();
        if (!cfg.configured) return json(400, { ok: false, error: 'missing_BLISSCORE_AFFILIATE_CODE' });
        if (!cfg.sandbox) return json(400, { ok: false, error: 'card_test_only_in_sandbox' });
        const number = TEST_CARDS[body.scenario] || TEST_CARDS.approved;
        const result = await createCardsClient(cfg).charge({
          orderId: `TIF-TEST-${randomUUID().slice(0, 18)}`,
          amount: 10,
          description: 'TIF sandbox test',
          card: { number, exp_month: '12', exp_year: String(new Date().getUTCFullYear() + 2), cvv: '123', holder_name: 'TIF PRUEBA' },
          customer: { name: 'TIF Prueba', email: 'innovation@likegroup.io' },
          billing: { street: 'Av. Tulum 1', city: 'Tulum', state: 'Quintana Roo', country: 'MX', postal_code: '77760' },
        });
        return json(200, { ok: true, environment: 'sandbox', scenario: body.scenario || 'approved', result });
      }
      case 'resolve-card':
        return json(200, { ok: true, ...(await (await getCheckout()).resolveCard({ attemptId: body.attemptId, charged: body.charged === true, reference: body.reference })) });
      case 'confirm-transfer':
        return json(200, { ok: true, ...(await (await getCheckout()).confirmTransfer({ reference: body.reference })) });
      default:
        return json(400, { ok: false, error: 'unknown_action' });
    }
  } catch (error) {
    if (error instanceof CheckoutError) return json(error.status, { ok: false, error: error.code });
    if (error instanceof WhaleVoteError) return json(error.status, { ok: false, error: error.code, ...error.extra });
    if (error instanceof BlokkoError) return json(502, { ok: false, error: 'blokko_error', status: error.status, response: error.body });
    return json(500, { ok: false, error: error.message });
  }
}
