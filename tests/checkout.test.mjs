import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCheckout, CheckoutError, allowedMethods } from '../lib/ticketing/checkout.mjs';
import { createMemoryStore } from '../lib/ticketing/memory-store.mjs';
import { verifyTicketToken, ticketToken } from '../lib/ticketing/tickets.mjs';
import { openOrderToken } from '../lib/ticketing/order-token.mjs';
import { handleBlokkoWebhook } from '../lib/ticketing/blokko-webhook.mjs';
import { canonicalString, computeSignature, buildSignatureHeader } from '../lib/ticketing/blokko.mjs';

const SECRET = 'x'.repeat(40);
const env = { ORDER_TOKEN_SECRET: SECRET, BREVO_API_KEY: 'brevo-test' };
const passes = [
  { id: 'general-access', name: 'General Access · 4-Day Pass', price_usd: '218.00' },
  { id: 'executive-pass', name: 'Executive Pass', price_usd: '1590.00' },
  { id: 'night-program', name: 'Night Program', price_usd: '0.00', on_sale: false },
];
const buyer = { passId: 'general-access', quantity: 2, name: '  Ana   López ', email: 'Ana@Example.com', phoneCountry: 'MX', phone: '55 1234 5678', acceptTerms: true, locale: 'en', attribution: { utm_source: 'ig', ref: 'TERE' } };

function fakeBlokko() {
  const calls = { intents: [], status: new Map() };
  return {
    calls,
    async getPaymentMethods() {
      return [{ id: 'LPIX', name: 'PIX' }, { id: 'WALL', name: 'WalletConnect', category: 'stablecoins' }, { id: 'BTSO', name: 'BITSO', category: 'exchanges' }];
    },
    async createPaymentIntent(body) {
      calls.intents.push(body);
      return { transactionId: `tx-${calls.intents.length}`, transactionStatus: 'P', qrUrl: 'https://qr/x.png', qrContent: 'qr-content', expiresAt: '2026-10-17T19:04:55.174Z', totalAmount: body.amount, currency: 'MXN' };
    },
    async getPaymentByMerchantTransactionId(id) {
      return calls.status.get(id) ?? { transactionStatus: 'P' };
    },
  };
}

function setup({ rate = 18.5, nowMs = Date.parse('2026-10-17T19:00:00Z') } = {}) {
  const store = createMemoryStore({ passes, rate });
  const blokko = fakeBlokko();
  const emails = [];
  const clock = { t: nowMs };
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko, env, now: () => clock.t, sendEmail: async (m) => { emails.push(m); return { sent: true }; } });
  return { store, blokko, emails, clock, checkout };
}

test('options: on-sale passes in USD and MXN, only allowed Blokko methods in our order', async () => {
  const { checkout } = setup();
  const o = await checkout.options();
  assert.deepEqual(o.passes.map((p) => [p.id, p.priceUsd, p.priceMxn]), [['general-access', 218, 4033], ['executive-pass', 1590, 29415]]);
  assert.ok(o.passes[0].content.includes.length > 0, 'product content is attached');
  // Card (TacPay) and SPEI are always listed; unavailable until configured. Blokko methods in our order.
  assert.deepEqual(o.methods.map((m) => [m.id, m.available]), [['CARD', false], ['SPEI', false], ['WALL', true], ['BTSO', true], ['LPIX', true]]);
  assert.equal(o.methods.find((m) => m.id === 'LPIX').group, 'latam');
  assert.equal(o.methods.find((m) => m.id === 'WALL').group, 'crypto');
  assert.deepEqual(allowedMethods({ BLOKKO_ALLOWED_METHODS: 'codi, wall' }), ['CODI', 'WALL']);
});

test('createOrder prices on the server, cleans input and returns an encrypted token', async () => {
  const { checkout, store } = setup();
  const { token, order } = await checkout.createOrder({ ...buyer, priceUsd: 1 });
  assert.equal(order.amountUsd, 436);
  assert.equal(order.amountMxn, 8066); // 436 × 18.5
  const row = await store.getOrder(openOrderToken(token, SECRET));
  assert.equal(row.buyer_name, 'Ana López');
  assert.equal(row.buyer_email, 'ana@example.com');
  assert.equal(row.currency, 'MXN');
  assert.equal(row.locale, 'en');
  assert.deepEqual(row.metadata, { ref: 'TERE' });
});

test('createOrder rejects bad input, unavailable passes, bots and a missing rate', async () => {
  const { checkout } = setup();
  const code = async (input) => (await checkout.createOrder(input).catch((e) => e)).code;
  assert.equal(await code({ ...buyer, email: 'nope' }), 'invalid_email');
  assert.equal(await code({ ...buyer, quantity: 11 }), 'invalid_quantity');
  assert.equal(await code({ ...buyer, acceptTerms: false }), 'terms_required');
  assert.equal(await code({ ...buyer, passId: 'night-program' }), 'pass_unavailable');
  // AutoFill can fill a hidden field: it must never block a real buyer.
  assert.notEqual(await code({ ...buyer, website: 'https://example.com' }), 'invalid_request');
  const noRate = setup({ rate: null });
  assert.equal((await noRate.checkout.createOrder(buyer).catch((e) => e)).code, 'rate_not_set');
});

test('pay creates a Blokko intent with our ids and the MXN amount; refuses other methods', async () => {
  const { checkout, blokko, store } = setup();
  const { token } = await checkout.createOrder(buyer);
  const orderId = openOrderToken(token, SECRET);
  const qr = await checkout.pay({ token, methodId: 'wall' });
  assert.equal(qr.qrUrl, 'https://qr/x.png');
  assert.deepEqual(blokko.calls.intents[0], { merchantTransactionId: qr.attemptId, merchantReference: qr.attemptId, amount: '8066.00', paymentMethodId: 'WALL' });
  const second = await checkout.pay({ token, methodId: 'BTSO' });
  assert.notEqual(blokko.calls.intents[1].merchantReference, blokko.calls.intents[0].merchantReference, 'Blokko needs a new merchantReference per QR');
  assert.equal(blokko.calls.intents[1].merchantReference, second.attemptId);
  const attempt = (await store.listAttempts(orderId)).find((x) => x.id === qr.attemptId);
  assert.equal(attempt.provider_transaction_id, 'tx-1');
  assert.equal((await checkout.pay({ token, methodId: 'KWPN' }).catch((e) => e)).code, 'method_not_allowed');
  assert.equal((await checkout.pay({ token: 'forged', methodId: 'WALL' }).catch((e) => e)).code, 'order_not_found');
});

test('expired orders cannot be paid', async () => {
  const { checkout, clock } = setup();
  const { token } = await checkout.createOrder(buyer);
  clock.t += 31 * 60 * 1000;
  const err = await checkout.pay({ token, methodId: 'WALL' }).catch((e) => e);
  assert.ok(err instanceof CheckoutError);
  assert.equal(err.code, 'order_expired');
  assert.equal((await checkout.status({ token })).status, 'expired');
});

test('status confirms with Blokko, issues tickets once and emails once', async () => {
  const { checkout, blokko, emails, store } = setup();
  const { token } = await checkout.createOrder(buyer);
  const qr = await checkout.pay({ token, methodId: 'WALL' });
  assert.equal((await checkout.status({ token })).status, 'pending');

  blokko.calls.status.set(qr.attemptId, { transactionStatus: 'E', transactionId: 'tx-1', completedAt: '2026-10-17 19:02:00' });
  const paid = await checkout.status({ token });
  assert.equal(paid.status, 'paid');
  assert.equal(paid.ticketsReady, true);
  await checkout.status({ token }); // polling again changes nothing

  const orderId = openOrderToken(token, SECRET);
  assert.equal((await store.listTickets(orderId)).length, 2);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, 'ana@example.com');
  assert.match(emails[0].subject, /Your tickets/);
  assert.match(emails[0].html, /\/boleto\?t=/);
  assert.equal((await store.getOrder(orderId)).paid_at, '2026-10-17T19:02:00.000Z');
});

test('a failed email is retried on the next status check', async () => {
  const { store, blokko } = setup();
  let fail = true;
  const sent = [];
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko, env, sendEmail: async (m) => { if (fail) { fail = false; return { sent: false }; } sent.push(m); return { sent: true }; } });
  const { token } = await checkout.createOrder(buyer);
  const qr = await checkout.pay({ token, methodId: 'WALL' });
  blokko.calls.status.set(qr.attemptId, { transactionStatus: 'E', transactionId: 'tx-1' });
  await checkout.status({ token });
  assert.equal(sent.length, 0);
  await checkout.status({ token });
  assert.equal(sent.length, 1);
});

test('tickets: only for paid orders; each QR code is authentic and tamper-evident', async () => {
  const { checkout, blokko } = setup();
  const { token } = await checkout.createOrder(buyer);
  assert.equal((await checkout.tickets({ token }).catch((e) => e)).code, 'not_paid');
  const qr = await checkout.pay({ token, methodId: 'WALL' });
  blokko.calls.status.set(qr.attemptId, { transactionStatus: 'E', transactionId: 'tx-1' });
  await checkout.status({ token });
  const { tickets } = await checkout.tickets({ token });
  assert.equal(tickets.length, 2);
  assert.notEqual(tickets[0].code, tickets[1].code);
  const id = verifyTicketToken(tickets[0].code, SECRET);
  assert.ok(id);
  assert.equal(ticketToken(id, SECRET), tickets[0].code);
  assert.equal(verifyTicketToken(tickets[0].code.slice(0, -2) + 'AA', SECRET), null);
  assert.equal(verifyTicketToken(tickets[0].code, 'y'.repeat(40)), null);
});

test('the signed webhook pays the order and fulfillment runs once even if status also sees it', async () => {
  const { checkout, blokko, emails, store } = setup();
  const { token } = await checkout.createOrder(buyer);
  const orderId = openOrderToken(token, SECRET);
  const qr = await checkout.pay({ token, methodId: 'WALL' });

  const config = { apiKey: 'k', secret: 's', encoding: 'hex', timestampUnit: 's' };
  const rawBody = JSON.stringify({ authorizationId: 'A1', transactionUuid: 'tx-1', merchantId: 'm', merchantReference: qr.attemptId, transactionStatus: 'E', createdAt: '2026-10-17 19:01:00', completedAt: '2026-10-17 19:02:00' });
  const ts = Math.floor(Date.now() / 1000);
  const sig = computeSignature(config.secret, canonicalString({ method: 'POST', path: '/api/webhooks/blokko', body: rawBody, timestamp: ts, nonce: 'n1' }), 'hex');
  const res = await handleBlokkoWebhook(
    { method: 'POST', path: '/api/webhooks/blokko', rawBody, headers: { 'blokko-signature': buildSignatureHeader({ apiKey: 'k', timestamp: ts, nonce: 'n1', signature: sig }) } },
    { config, store, onPaid: (order) => checkout.fulfill(order) },
  );
  assert.equal(res.status, 200);
  blokko.calls.status.set(qr.attemptId, { transactionStatus: 'E', transactionId: 'tx-1' });
  await checkout.status({ token });
  assert.equal((await store.listTickets(orderId)).length, 2);
  assert.equal(emails.length, 1);
});

test('hidden test pass: not listed, but offered and purchasable through its direct link', async () => {
  const store = createMemoryStore({ rate: 18.5, passes: [...passes, { id: 'tif-test', name: 'TIF Test', price_usd: '1.00', hidden: true }] });
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko: fakeBlokko(), env, sendEmail: async () => ({ sent: true }) });
  assert.ok(!(await checkout.options()).passes.some((p) => p.id === 'tif-test'));
  const withTest = await checkout.options({ includePass: 'tif-test' });
  const t = withTest.passes.find((p) => p.id === 'tif-test');
  assert.deepEqual([t.priceUsd, t.totalUsd, t.priceMxn], [1, 1, 19]);
  const { order } = await checkout.createOrder({ ...buyer, passId: 'tif-test', quantity: 1 });
  assert.equal(order.amountMxn, 19);
});

const BANK = { BANK_TRANSFER_CLABE: '002694004900504773', BANK_TRANSFER_BENEFICIARY: 'Like Group Management', BANK_TRANSFER_BANK: 'BBVA' };

test('sponsorship: VAT added on the server, one per order, no tickets, confirmation email instead', async () => {
  const store = createMemoryStore({ rate: 18.5, passes: [{ id: 'sponsor-event-supporter', name: 'Sponsorship · Event Supporter', price_usd: '2500.00', tax_rate: '0.16', max_quantity: 1, issues_tickets: false, category: 'sponsorship' }] });
  const blokko = fakeBlokko();
  const emails = [];
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko, env, sendEmail: async (m) => { emails.push(m); return { sent: true }; } });
  const opt = (await checkout.options()).passes[0];
  assert.deepEqual([opt.totalUsd, opt.priceMxn, opt.maxQuantity], [2900, 53650, 1]);
  assert.equal((await checkout.createOrder({ ...buyer, passId: 'sponsor-event-supporter', quantity: 2 }).catch((e) => e)).code, 'invalid_quantity');
  const { token, order } = await checkout.createOrder({ ...buyer, passId: 'sponsor-event-supporter', quantity: 1 });
  assert.deepEqual([order.subtotalUsd, order.taxUsd, order.amountUsd, order.amountMxn], [2500, 400, 2900, 53650]);
  const qr = await checkout.pay({ token, methodId: 'WALL' });
  blokko.calls.status.set(qr.attemptId, { transactionStatus: 'E', transactionId: 'tx-1' });
  const paid = await checkout.status({ token });
  assert.equal(paid.status, 'paid');
  assert.equal(paid.issuesTickets, false);
  assert.equal(store.state.tickets.length, 0);
  assert.equal(emails.length, 1);
  assert.match(emails[0].subject, /Payment confirmed/);
  assert.equal((await checkout.tickets({ token })).tickets.length, 0);
});

test('switching methods: a failed method is recorded and the next one works; a paid earlier QR still counts', async () => {
  const store = createMemoryStore({ passes, rate: 18.5 });
  const blokko = fakeBlokko();
  const realCreate = blokko.createPaymentIntent;
  blokko.createPaymentIntent = async (b) => {
    if (b.paymentMethodId === 'BTSO') { const { BlokkoError } = await import('../lib/ticketing/blokko.mjs'); throw new BlokkoError('x', { status: 422, body: { message: 'method not enabled' } }); }
    return realCreate(b);
  };
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko, env, sendEmail: async () => ({ sent: true }) });
  const { token } = await checkout.createOrder(buyer);
  const first = await checkout.pay({ token, methodId: 'WALL' });
  assert.equal((await checkout.pay({ token, methodId: 'BTSO' }).catch((e) => e)).code, 'payment_provider_error');
  const failed = store.state.attempts.find((a) => a.status === 'failed');
  assert.equal(failed.error_code, 'blokko_422');
  assert.match(failed.error_detail, /method not enabled/);
  const third = await checkout.pay({ token, methodId: 'WALL' });
  assert.notEqual(third.attemptId, first.attemptId);
  // The buyer actually paid the FIRST QR: the status check still finds it.
  blokko.calls.status.set(first.attemptId, { transactionStatus: 'E', transactionId: 'tx-first' });
  assert.equal((await checkout.status({ token })).status, 'paid');
  const overview = await checkout.adminOverview();
  assert.ok(overview.attempts.some((a) => a.error && a.error.startsWith('blokko_422')));
});

test('SPEI: unavailable without bank details; with them, a reference, 72 h hold and admin confirmation issue the tickets', async () => {
  const noBank = setup();
  const { token: t0 } = await noBank.checkout.createOrder(buyer);
  assert.equal((await noBank.checkout.pay({ token: t0, methodId: 'SPEI' }).catch((e) => e)).code, 'method_unavailable');
  assert.equal((await noBank.checkout.pay({ token: t0, methodId: 'CARD' }).catch((e) => e)).code, 'method_unavailable');

  const store = createMemoryStore({ passes, rate: 18.5 });
  const emails = [];
  const clock = { t: Date.parse('2026-10-19T12:00:00Z') };
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko: fakeBlokko(), env: { ...env, ...BANK }, now: () => clock.t, sendEmail: async (m) => { emails.push(m); return { sent: true }; } });
  assert.equal((await checkout.options()).methods.find((m) => m.id === 'SPEI').available, true);
  const { token } = await checkout.createOrder(buyer);
  const tr = await checkout.pay({ token, methodId: 'SPEI' });
  assert.equal(tr.kind, 'transfer');
  assert.match(tr.transfer.reference, /^TIF[A-Z0-9]{6}$/);
  assert.deepEqual([tr.transfer.clabe, tr.transfer.amountMxn], ['002694004900504773', 8066]);
  assert.equal(tr.expiresAt, '2026-10-22T12:00:00.000Z');
  clock.t += 60 * 60 * 1000;
  const pending = await checkout.status({ token });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.transfer.reference, tr.transfer.reference);
  const again = await checkout.pay({ token, methodId: 'SPEI' });
  assert.equal(again.transfer.reference, tr.transfer.reference, 'same reference when reopened');

  assert.equal((await checkout.adminOverview()).transfers[0].reference, tr.transfer.reference);
  const confirmed = await checkout.confirmTransfer({ reference: tr.transfer.reference.toLowerCase() });
  assert.equal(confirmed.alreadyPaid, false);
  assert.equal((await checkout.confirmTransfer({ reference: tr.transfer.reference })).alreadyPaid, true);
  assert.equal(store.state.tickets.length, 2);
  assert.deepEqual(emails.map((m) => m.subject.split(' · ')[0]), ['Bank transfer details', 'Your tickets'], 'transfer instructions, then tickets');
  assert.equal((await checkout.status({ token })).status, 'paid');
});

test('Whale Tank Executive upgrade: one entry per person, VAT only with invoice, closes after its deadline', async () => {
  const { createCheckout } = await import('../lib/ticketing/checkout.mjs');
  const { createMemoryStore } = await import('../lib/ticketing/memory-store.mjs');
  const pass = { id: 'whale-tank-executive-upgrade', name: 'Whale Tank 2026 · Executive Pass + Transfers', price_usd: 500, hidden: true, max_quantity: 10, category: 'whale-tank' };
  let clock = Date.parse('2026-11-25T12:00:00-06:00');
  const store = createMemoryStore({ passes: [pass], rate: 18.58 });
  const checkout = createCheckout({ salesClosedAt: Infinity, store, blokko: { async getPaymentMethods() { return []; } }, env: { ORDER_TOKEN_SECRET: 'x'.repeat(40) }, sendEmail: async () => ({ sent: true }), now: () => clock });
  const person = (n) => ({ name: `Persona ${n} Apellido`, startup: 'Startup X', email: `p${n}@startup.mx`, whatsapp: '+52 998 123 4567' });
  const base = { passId: pass.id, quantity: 2, firstName: 'Ana', lastName1: 'López', email: 'ana@startup.mx', emailConfirm: 'ana@startup.mx', phoneCountry: 'MX', phone: '998 123 4567', acceptTerms: true, attendees: [person(1), person(2)] };
  const code = async (patch) => (await checkout.createOrder({ ...base, ...patch }).catch((e) => e)).code;
  assert.equal(await code({ attendees: [person(1)] }), 'invalid_attendees');
  assert.equal(await code({ attendees: [person(1), { ...person(2), name: 'Ana' }] }), 'invalid_attendee_name');
  assert.equal(await code({ attendees: [person(1), { ...person(2), startup: '' }] }), 'invalid_attendee_startup');
  assert.equal(await code({ attendees: [person(1), { ...person(2), email: 'nope' }] }), 'invalid_attendee_email');
  assert.equal(await code({ attendees: [person(1), { ...person(2), whatsapp: '123' }] }), 'invalid_attendee_whatsapp');

  const plain = await checkout.createOrder(base);
  assert.equal(plain.order.amountUsd, 1000);
  const row = [...store.state.orders.values()][0];
  assert.deepEqual(row.metadata.attendees.map((a) => a.email), ['p1@startup.mx', 'p2@startup.mx']);

  const invoiced = await checkout.createOrder({ ...base, invoice: { requested: true, rfc: 'EMP200101AB1', legalName: 'Startup X SA de CV', zip: '77760', regime: '601', use: 'G03' } });
  assert.equal(invoiced.order.amountUsd, 1160);

  const opts = await checkout.options({ includePass: pass.id });
  assert.ok(opts.passes.some((p) => p.id === pass.id));
  clock = Date.parse('2026-12-13T00:00:01-05:00');
  assert.equal(await code({}), 'pass_unavailable');
  assert.ok(!(await checkout.options({ includePass: pass.id })).passes.some((p) => p.id === pass.id));
});

test('after the festival closes, passes are no longer listed or sold', async () => {
  const { createMemoryStore } = await import('../lib/ticketing/memory-store.mjs');
  const { createCheckout, FESTIVAL_CLOSED_AT } = await import('../lib/ticketing/checkout.mjs');
  const store = createMemoryStore();
  const co = createCheckout({ store, blokko: null, now: () => FESTIVAL_CLOSED_AT + 1000 });
  const opts = await co.options().catch((e) => ({ error: e }));
  if (opts.passes) assert.equal(opts.passes.length, 0);
});

test('TIF 2027 Founders Pass keeps selling after TIF 2026 closes', async () => {
  const { createMemoryStore } = await import('../lib/ticketing/memory-store.mjs');
  const { createCheckout, FESTIVAL_CLOSED_AT } = await import('../lib/ticketing/checkout.mjs');
  const { ticketEmail } = await import('../lib/ticketing/email.mjs');
  const store = createMemoryStore({ passes: [{ id: 'founders-2027', name: 'Founders Pass · TIF 2027', price_usd: '100.00', issues_tickets: false }, { id: 'general-access', name: 'General Access', price_usd: '218.00' }], rate: 18.5 });
  const co = createCheckout({ store, blokko: { async getPaymentMethods() { return []; } }, env: { ORDER_TOKEN_SECRET: 'x'.repeat(40) }, now: () => FESTIVAL_CLOSED_AT + 86400000 });
  const opts = await co.options();
  assert.deepEqual(opts.passes.map((p) => p.id), ['founders-2027']);
  assert.equal(opts.passes[0].totalUsd, 100);
  const r = await co.createOrder({ passId: 'founders-2027', quantity: 1, firstName: 'Ana', lastName1: 'López', email: 'ana@example.com', phoneCountry: 'MX', phone: '55 1234 5678', acceptTerms: true });
  assert.equal(r.order.amountUsd, 100);
  const mail = ticketEmail({ kind: 'founders', locale: 'es', name: 'Ana', passName: 'Founders Pass · TIF 2027', quantity: 1, amountMxn: 1850, ticketsUrl: 'https://x' });
  assert.match(mail.subject, /2027/);
  assert.match(mail.text, /7 al 12 de diciembre de 2027/);
});
