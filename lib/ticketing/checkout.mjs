// Checkout service: product → order → payment (card via TacPay/BlissCore, Blokko QR, SPEI transfer)
// → paid → tickets → email.
// Independent of the HTTP runtime so it can be tested with the memory store and a fake Blokko client.
//
// Money rules: prices come from the database (never from the browser), plus VAT where the product
// has it, converted to MXN at TIF's current rate and rounded up to the whole peso; the order keeps
// the rate it was charged at. The signed Blokko webhook is the source of truth; the status check also
// asks Blokko directly (authenticated API) so the buyer is not left waiting. Bank transfers are
// confirmed by an admin. Cards are charged synchronously (BlissCore has no webhook or status query): an
// approved answer marks the order paid at once; a timeout leaves the attempt 'unconfirmed' and blocks
// further payments on that order until an admin checks the BlissCore panel. Every path marks the order paid exactly once (mark_order_paid) and issuing
// tickets is idempotent.

import { randomUUID, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { usdToMxn } from './pricing.mjs';
import { sealOrderToken, openOrderToken } from './order-token.mjs';
import { ticketToken, tokenHash } from './tickets.mjs';
import { ticketEmail, transferEmail, sendTicketEmail } from './email.mjs';
import { clabeIsValid } from './bank-account.mjs';
import { countryOptions, normalizePhone, validateInvoice, TAX_REGIMES, CFDI_USES } from './buyer.mjs';
import { toUtcIso, BlokkoError } from './blokko.mjs';
import { validateCard, validateBilling } from './blisscore.mjs';
import { CATEGORIES, PRODUCTS } from './catalog-content.mjs';

const L = (v, locale) => (v && typeof v === 'object' ? v[locale] || v.es || v.en || '' : v || '');

// Blokko methods offered at checkout, in display order (override with BLOKKO_ALLOWED_METHODS).
// Seller commission agreed with the team on Nov 18, 2026: 25% on paid sales for everyone in the network.
export const SELLER_COMMISSION_PCT = 25;
// VIP Ambassador Network: a VIP earns 5% more on every paid sale made by the ambassadors they activated
// (one level only, direct recruits). Nothing is paid for signing people up.
export const VIP_OVERRIDE_PCT = 5;
// Ambassador network (Iván, Dec 4): every ticket buyer becomes an ambassador automatically. Once 2 different
// people have bought with their link, they also earn VIP_OVERRIDE_PCT on the sales of the ambassadors they referred.
export const NETWORK_UNLOCK_BUYERS = 2;
// Guest-link discounts by pass (Iván + Alexis, Dec 5): any seller / ambassador code gives 50% off the
// regular Day Pass price (US$78 ≈ MXN 1,500 → US$39). Other passes keep the code's own percent_off.
export const PASS_DISCOUNT_PCT = { 'day-pass': 50 };
export const promoPctFor = (promo, passId) => {
  if (!promo) return 0;
  if (passId && PASS_DISCOUNT_PCT[passId] != null) return PASS_DISCOUNT_PCT[passId];
  return !Array.isArray(promo.applies_to) || !promo.applies_to.length || promo.applies_to.includes(passId) ? Number(promo.percent_off) : 0;
};

// Private partner pages that carry a brief form (slug → display name).
// Who gets the heads-up when a brief arrives (the answers stay in /admin/briefs).
export const BRIEF_NOTIFY = ['innovation@likegroup.io', 'alexis@minimalist.mx'];
export const BRIEF_PAGES = new Map([['la-fortaleza-del-tigre', 'La Fortaleza del Tigre'], ['terminal-va', 'Solicitud de terminal VA']]);

// CLABE: 18 digits, last one is a check digit (weights 3,7,1).
export function validClabe(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (!/^\d{18}$/.test(d)) return false;
  const w = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (Number(d[i]) * w[i % 3]) % 10;
  return (10 - (sum % 10)) % 10 === Number(d[17]);
}
const BANKS = { '002': 'Banamex', '012': 'BBVA', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank', '058': 'Banregio', '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '646': 'STP', '638': 'Nu México', '722': 'Mercado Pago' };
export const clabeBank = (clabe) => BANKS[String(clabe).slice(0, 3)] || `Banco ${String(clabe).slice(0, 3)}`;

// Validates the "where do we pay you" block of /vende. Mexico: account holder + CLABE. Abroad: free text.
function payoutRow({ holder, clabe, abroad } = {}) {
  const h = String(holder || '').replace(/\s+/g, ' ').trim();
  if (h.length < 3 || h.length > 80 || /[<>]|https?:/i.test(h)) throw new CheckoutError('invalid_holder');
  const a = String(abroad || '').replace(/[<>]/g, '').trim();
  if (a) {
    if (a.length < 8 || a.length > 300) throw new CheckoutError('invalid_abroad');
    return { holder_name: h, clabe: null, abroad_details: a };
  }
  const c = String(clabe || '').replace(/\D/g, '');
  if (!validClabe(c)) throw new CheckoutError('invalid_clabe');
  return { holder_name: h, clabe: c, abroad_details: null };
}

export const DEFAULT_METHODS = ['WALL', 'BCLN', 'CRPT', 'CASH', 'CETS', 'BTSO', 'CODI', 'LPIX', 'KWCL'];
export const ORDER_TTL_MINUTES = 30;
export const TRANSFER_TTL_HOURS = 72;
export const MAX_ATTEMPTS = 20;
export const MAX_QUANTITY = 10;
export const MAX_CARD_ATTEMPTS = 5;          // per order: stops card testing on one order
export const CARD_FAILURE_WINDOW_MIN = 15;   // site-wide circuit breaker against card testing
export const CARD_FAILURE_LIMIT = 25;
const ORDER_TOKEN_TTL = 60 * 60 * 24 * 120; // the link in the ticket email stays valid through the event

const B = (en, es) => ({ en, es });
// How each method is presented: group, friendly name and a one-line explanation.
export const METHOD_INFO = {
  CARD: { group: 'card', provider: 'tacpay', name: 'Visa / Mastercard', hint: B('Credit or debit · cards issued in Mexico', 'Crédito o débito · tarjetas emitidas en México'), how: B('Enter your card details; the charge is approved instantly by TacPay. Foreign cards are not accepted yet.', 'Escribe los datos de tu tarjeta; TacPay aprueba el cargo al momento. Por ahora no se aceptan tarjetas extranjeras.') },
  SPEI: { group: 'bank', provider: 'manual', name: B('Bank transfer', 'Transferencia bancaria'), hint: B('SPEI from Mexico or international wire', 'SPEI desde México o transferencia internacional'), how: B('Transfer the exact amount with your reference. We confirm it and send your purchase (up to 1 business day).', 'Transfiere el monto exacto con tu referencia. Lo confirmamos y te enviamos tu compra (hasta 1 día hábil).') },
  CODI: { group: 'bank', provider: 'blokko', name: 'CoDi', hint: B('Your bank app · pesos', 'App de tu banco · pesos'), how: B('Scan the QR with your Mexican bank app (CoDi by Banxico) and pay in pesos.', 'Escanea el QR con la app de tu banco (CoDi de Banxico) y paga en pesos.') },
  BTSO: { group: 'bank', provider: 'blokko', name: 'Bitso', hint: B('Pesos or crypto balance', 'Saldo en pesos o cripto'), how: B('Scan the QR with the Bitso app and pay from your balance.', 'Escanea el QR con la app de Bitso y paga con tu saldo.') },
  WALL: { group: 'crypto', provider: 'blokko', name: 'WalletConnect', hint: B('USDC / USDT · MetaMask, Trust, Tether…', 'USDC / USDT · MetaMask, Trust, Tether…'), how: B('Scan with your wallet and approve the stablecoin payment.', 'Escanea con tu wallet y aprueba el pago en stablecoins.') },
  BCLN: { group: 'crypto', provider: 'blokko', name: 'Bitcoin Lightning', hint: B('Muun, Phoenix, Wallet of Satoshi…', 'Muun, Phoenix, Wallet of Satoshi…'), how: B('Scan the Lightning invoice with your Bitcoin wallet. It confirms in seconds.', 'Escanea la factura Lightning con tu wallet de Bitcoin. Se confirma en segundos.') },
  CRPT: { group: 'crypto', provider: 'blokko', name: 'Crypto.com', hint: B('Crypto.com app', 'App de Crypto.com'), how: B('Scan the QR with the Crypto.com app and pay from your balance.', 'Escanea el QR con la app de Crypto.com y paga con tu saldo.') },
  CETS: { group: 'crypto', provider: 'blokko', name: 'CETES (Solana)', hint: B('Tokenized CETES on Solana', 'CETES tokenizados en Solana'), how: B('Scan with your Solana wallet and pay with tokenized CETES.', 'Escanea con tu wallet de Solana y paga con CETES tokenizados.') },
  LPIX: { group: 'latam', provider: 'blokko', name: 'PIX', hint: B('Brazil · any bank app', 'Brasil · app de cualquier banco'), how: B('Scan the QR with your Brazilian bank app and pay with PIX.', 'Escanea el QR con la app de tu banco en Brasil y paga con PIX.') },
  KWCL: { group: 'latam', provider: 'blokko', name: 'Khipu', hint: B('Chile · bank transfer', 'Chile · transferencia bancaria'), how: B('Scan the QR and pay from your Chilean bank with Khipu.', 'Escanea el QR y paga desde tu banco en Chile con Khipu.') },
  CASH: { group: 'crypto', provider: 'blokko', name: 'Cash App', hint: B('Bitcoin from Cash App (US)', 'Bitcoin desde Cash App (EE. UU.)'), how: B('Scan the QR with Cash App and pay with Bitcoin.', 'Escanea el QR con Cash App y paga con Bitcoin.') },
};
export const METHOD_GROUPS = [
  { id: 'card', name: B('Card', 'Tarjeta') },
  { id: 'bank', name: B('Pesos: banks and apps', 'Pesos: bancos y apps') },
  { id: 'crypto', name: B('Crypto and stablecoins', 'Cripto y stablecoins') },
  { id: 'latam', name: B('Local payments in Latin America', 'Pagos locales en Latinoamérica') },
];

export class CheckoutError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.name = 'CheckoutError';
    this.code = code;
    this.status = status;
  }
}

export function allowedMethods(env = process.env) {
  const list = (env.BLOKKO_ALLOWED_METHODS || DEFAULT_METHODS.join(',')).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  return [...new Set(list)];
}

export function bankTransferConfig(env = process.env) {
  const clabe = String(env.BANK_TRANSFER_CLABE || '').replace(/\s+/g, '');
  if (!clabeIsValid(clabe) || !env.BANK_TRANSFER_BENEFICIARY || !env.BANK_TRANSFER_BANK) return null;
  const opt = (k) => String(env[k] || '').trim() || null;
  // International wires (from outside Mexico): only when SWIFT and account number are set.
  const swift = opt('BANK_TRANSFER_SWIFT');
  const account = opt('BANK_TRANSFER_ACCOUNT');
  const international = swift && account ? { swift, account, branch: opt('BANK_TRANSFER_BRANCH'), aba: opt('BANK_TRANSFER_ABA') } : null;
  return { clabe, beneficiary: env.BANK_TRANSFER_BENEFICIARY, bank: env.BANK_TRANSFER_BANK, international };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const round2 = (n) => Math.round(n * 100) / 100;
// Products with a sales deadline (`availableUntil`, ISO date-time) stop selling after it.
// TIF 2026 is over: after FESTIVAL_CLOSED_AT nothing sells unless a product opts in with `postFest: true`.
export const FESTIVAL_CLOSED_AT = Date.parse('2026-12-13T08:00:00Z'); // Sun Dec 13, 03:00 Tulum
const isAvailable = (content, nowMs, closedAt = FESTIVAL_CLOSED_AT) => (nowMs < closedAt || content?.postFest === true) && (!content?.availableUntil || nowMs <= Date.parse(content.availableUntil));
// Day passes: the festival day chosen at checkout is part of the product name everywhere (emails, order page, admin).
function orderPassName(pass, order) {
  const base = pass?.name ?? order?.pass_id;
  const id = order?.metadata?.festival_day;
  const day = id && (PRODUCTS[order.pass_id]?.days || []).find((d) => d.id === id);
  return day ? `${base} · ${order.locale === 'en' ? day.en : day.es}` : base;
}
export function validateAttendees(list, quantity) {
  if (!Array.isArray(list) || list.length !== quantity) throw new CheckoutError('invalid_attendees');
  return list.map((a) => {
    const name = clean(a?.name, 120);
    const startup = clean(a?.startup, 120);
    const email = clean(a?.email, 160).toLowerCase();
    const whatsapp = clean(a?.whatsapp, 30);
    if (name.length < 5 || name.split(' ').length < 2) throw new CheckoutError('invalid_attendee_name');
    if (startup.length < 2) throw new CheckoutError('invalid_attendee_startup');
    if (!EMAIL_RE.test(email)) throw new CheckoutError('invalid_attendee_email');
    const digits = whatsapp.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) throw new CheckoutError('invalid_attendee_whatsapp');
    return { name, startup, email, whatsapp };
  });
}
const ceilPeso = (n) => Math.ceil(Math.round(n * 100) / 100);
const CARD_VALIDATION = {
  invalid_card: 'card_invalid', invalid_expiry: 'card_invalid_expiry', invalid_cvv: 'card_invalid_cvv',
  invalid_holder: 'card_invalid_holder', card_brand_not_supported: 'card_brand_not_supported',
};
const CARD_ERRORS = {
  insufficient_funds: 'card_insufficient_funds', expired_card: 'card_expired', invalid_cvv: 'card_invalid_cvv',
  invalid_card: 'card_invalid', invalid_expiry: 'card_invalid_expiry', processor_error: 'card_try_again', internal_error: 'card_try_again',
};

// Server-side price of `quantity` units at `rate`. Products with a fixed MXN price (Business Pass) are
// charged that exact amount; USD-priced products are converted and rounded up to the whole peso.
export function priceOf(pass, quantity, rate) {
  const taxRate = Number(pass.tax_rate || 0);
  if (pass.price_mxn != null && Number(pass.price_mxn) > 0) {
    const subtotalMxn = round2(Number(pass.price_mxn) * quantity);
    const amountMxn = ceilPeso(subtotalMxn * (1 + taxRate));
    const amountUsd = round2(amountMxn / rate);
    return { currency: 'MXN', unitUsd: round2(Number(pass.price_mxn) / rate), taxUsd: round2((amountMxn - subtotalMxn) / rate), amountUsd, amountMxn };
  }
  const unitUsd = Number(pass.price_usd);
  const subtotal = round2(unitUsd * quantity);
  const taxUsd = round2(subtotal * taxRate);
  const amountUsd = round2(subtotal + taxUsd);
  return { currency: 'USD', unitUsd, taxUsd, amountUsd, amountMxn: usdToMxn(amountUsd, rate) };
}

const PANEL_GOAL = 25;
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newTransferReference = () => `TIF${Array.from({ length: 6 }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join('')}`;

export function createCheckout({ store, blokko, cards = null, emailDomainOk = null, codeNumber = (wide) => (wide ? randomInt(1000, 10000) : randomInt(100, 1000)), env = process.env, now = () => Date.now(), sendEmail = sendTicketEmail, siteUrl = 'https://www.tuluminnovationfest.com', salesClosedAt = FESTIVAL_CLOSED_AT }) {
  const secret = env.ORDER_TOKEN_SECRET;
  const loginHash = (mail, code) => createHash('sha256').update(`${secret}:seller-login:${mail}:${code}`).digest('hex');
  // Seller session: a token from sellerLoginVerify. Returns the email or throws.
  const sellerSession = (token) => {
    const v = String((token ? openOrderToken(token, secret, { now: now() }) : null) || '');
    if (v.startsWith('seller:')) return { email: v.slice(7), full: true, code: null };
    if (v.startsWith('sellerv:')) { const [mail, code] = v.slice(8).split('|'); return { email: mail, full: false, code: code || null }; }
    throw new CheckoutError('login_required', 401);
  };
  const sellerEmail = (token) => sellerSession(token).email;
  const blokkoMethods = allowedMethods(env);
  const bank = bankTransferConfig(env);
  // Sandbox cards approve test numbers (4111…): never sell real tickets with them on the live site.
  const cardsLive = Boolean(cards?.configured) && !(cards.sandbox && env.VERCEL_ENV === 'production' && env.BLISSCORE_SANDBOX_IN_CHECKOUT !== 'true');

  const orderFromToken = async (token) => {
    const id = token ? openOrderToken(token, secret, { now: now() }) : null;
    const order = id ? await store.getOrder(id) : null;
    if (!order) throw new CheckoutError('order_not_found', 404);
    return order;
  };

  // Speaker Challenge: a valid code for this pass, or a CheckoutError. Never called without a code,
  // so sales without a code don't depend on the promo_codes table.
  const normCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const resolvePromo = async (rawCode, passId) => {
    const code = normCode(rawCode);
    if (code.length < 3) throw new CheckoutError('promo_invalid');
    let promo = null;
    try { promo = await store.getPromoCode(code); } catch { throw new CheckoutError('promo_invalid'); }
    if (!promo || !promo.active) throw new CheckoutError('promo_invalid');
    if (passId && PASS_DISCOUNT_PCT[passId] == null && Array.isArray(promo.applies_to) && promo.applies_to.length && !promo.applies_to.includes(passId)) throw new CheckoutError('promo_not_applicable');
    return promo;
  };
  const discounted = (pass, pct) => ({
    ...pass,
    price_usd: round2(Number(pass.price_usd) * (1 - pct / 100)),
    price_mxn: pass.price_mxn != null && Number(pass.price_mxn) > 0 ? round2(Number(pass.price_mxn) * (1 - pct / 100)) : pass.price_mxn,
  });

  const transferInfo = (order) => (order.payment_method === 'SPEI' && order.transfer_reference && bank
    ? { reference: order.transfer_reference, clabe: bank.clabe, beneficiary: bank.beneficiary, bank: bank.bank, international: bank.international, amountMxn: Number(order.amount_mxn) }
    : null);

  const summary = (order, pass) => ({
    orderId: order.id,
    status: order.status === 'pending' && Date.parse(order.expires_at) < now() ? 'expired' : order.status,
    passId: order.pass_id,
    passName: orderPassName(pass, order),
    category: pass?.category ?? 'festival',
    issuesTickets: pass ? pass.issues_tickets !== false : true,
    quantity: order.quantity,
    subtotalUsd: round2(Number(order.amount_usd) - Number(order.tax_usd || 0)),
    taxUsd: Number(order.tax_usd || 0),
    amountUsd: Number(order.amount_usd),
    amountMxn: Number(order.amount_mxn),
    rate: Number(order.fx_usd_mxn),
    expiresAt: order.expires_at,
    pricedIn: pass?.price_mxn != null ? 'MXN' : 'USD',
    paymentMethod: order.payment_method ?? null,
    transfer: transferInfo(order),
    buyerName: order.buyer_name,
    buyerEmail: order.buyer_email,
    promo: order.metadata?.promo ? { code: order.metadata.promo.code, speaker: order.metadata.promo.speaker, percentOff: order.metadata.promo.percent_off, listAmountMxn: order.metadata.promo.list_amount_mxn, discountMxn: order.metadata.promo.discount_mxn } : null,
  });

  // Speaker Challenge totals from paid orders only (tickets = festival-pass quantity; revenue = every product).
  const TICKET_PASSES = new Set(['general-access', 'executive-pass', 'community-access', 'day-pass', 'day-pass-community', 'cyber-general', 'cyber-executive']);
  async function challengeData() {
    const [codes, paid] = await Promise.all([store.listPromoCodes(), store.listPromoPaidOrders()]);
    const sold = new Map();
    for (const o of paid) {
      const t = sold.get(o.promo_code) || { tickets: 0, orders: 0, revenueMxn: 0, emails: new Set() };
      if (!o.pass_id || TICKET_PASSES.has(o.pass_id)) t.tickets += Number(o.quantity) || 0;
      t.orders += 1; t.revenueMxn = round2(t.revenueMxn + Number(o.amount_mxn || 0));
      t.emails.add(String(o.buyer_email || `order-${t.orders}`).toLowerCase());
      sold.set(o.promo_code, t);
    }
    const rows = codes.map((c) => {
      const { emails, ...t } = sold.get(c.code) || { tickets: 0, orders: 0, revenueMxn: 0, emails: new Set() };
      t.buyers = emails.size;
      const goal = c.tier === 'A' || c.tier === 'Equipo TIF' || c.tier === 'Panel' ? null : (c.goal_tickets || null);
      return { ...c, ...t, goal, pct: goal ? Math.round(t.tickets / goal * 100) : null, courtesies: Math.floor(t.tickets / 5) };
    });
    return { rows, panelGoal: PANEL_GOAL };
  }

  // Seller code from a person's name: first name + 3 random digits (ANA482); 4 digits after a few collisions.
  async function mintSellerCode(name, fields) {
    const base = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/\s+/)
      .map((w) => w.replace(/[^A-Z]/g, '')).find((w) => w.length >= 2)?.slice(0, 8) || 'AMIGO';
    for (let i = 0; i < 12; i++) {
      const c = `${base}${codeNumber(i >= 6)}`;
      if (await store.getPromoCode(c)) continue;
      try {
        return await store.createPromoCode({ code: c, speaker_name: name, tier: 'Comunidad', percent_off: 10, applies_to: ['general-access', 'executive-pass'], active: true, sort_order: 1000, commission_pct: SELLER_COMMISSION_PCT, ...fields });
      } catch (e) {
        if (e?.status === 409 || /duplicate|23505/.test(String(e?.message))) continue; // taken in the meantime: try another number
        throw e;
      }
    }
    throw new CheckoutError('code_taken', 409);
  }
  const ambassadorUrl = (code) => `${siteUrl}/vende/${code}`;

  // Every ticket buyer becomes an ambassador: their own code, credited to whoever referred them.
  // Idempotent (one code per email); never blocks the tickets.
  async function ensureAmbassador(order) {
    const mail = String(order.buyer_email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(mail)) return null;
    const mine = await store.findPromoByEmail(mail);
    if (mine) return mine.active ? { code: mine.code, url: ambassadorUrl(mine.code), created: false } : null;
    const name = String(order.buyer_name || '').replace(/\s+/g, ' ').trim().slice(0, 60) || mail.split('@')[0];
    let recruitedBy = null;
    if (order.promo_code) {
      const ref = await store.getPromoCode(order.promo_code).catch(() => null);
      if (ref && ref.active) recruitedBy = ref.code;
    }
    const row = await mintSellerCode(name, { email: mail, phone: order.buyer_phone || null, source: 'buyer', ...(recruitedBy ? { recruited_by: recruitedBy } : {}) });
    return { code: row.code, url: ambassadorUrl(row.code), created: true };
  }
  async function ambassadorOf(email) {
    const row = email ? await store.findPromoByEmail(String(email).toLowerCase()).catch(() => null) : null;
    return row && row.active ? { code: row.code, url: ambassadorUrl(row.code) } : null;
  }

  async function fulfill(order) {
    if (order.status !== 'paid') return [];
    const pass = await store.getPass(order.pass_id);
    const issues = pass ? pass.issues_tickets !== false : true;
    let tickets = [];
    if (issues) {
      const rows = Array.from({ length: order.quantity }, (_, i) => {
        const id = randomUUID();
        return { id, order_id: order.id, pass_id: order.pass_id, seq: i + 1, holder_name: order.buyer_name, holder_email: order.buyer_email, token_hash: tokenHash(ticketToken(id, secret)) };
      });
      await store.insertTickets(rows);
      tickets = await store.listTickets(order.id);
    }

    if (await store.claimTicketEmail(order.id)) {
      let ambassador = null;
      if (issues) { try { ambassador = await ensureAmbassador(order); } catch { ambassador = null; } }
      const token = sealOrderToken(order.id, secret, { ttlSeconds: ORDER_TOKEN_TTL, now: now() });
      const message = ticketEmail({
        kind: PRODUCTS[order.pass_id]?.emailKind || (issues ? 'tickets' : pass?.category === 'merch' ? 'pickup' : 'confirmation'),
        locale: order.locale || 'es',
        orderRef: String(order.id).slice(0, 8).toUpperCase(),
        note: L(PRODUCTS[order.pass_id]?.emailNote, order.locale || 'es'),
        name: order.buyer_name,
        passName: orderPassName(pass, order),
        quantity: order.quantity,
        amountMxn: order.amount_mxn,
        ticketsUrl: `${siteUrl}/boleto?t=${encodeURIComponent(token)}`,
        ambassadorUrl: ambassador?.url || null,
      });
      let result;
      try {
        result = await sendEmail({ ...message, to: order.buyer_email, name: order.buyer_name }, { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL });
      } catch {
        result = { sent: false };
      }
      if (!result.sent) await store.releaseTicketEmail(order.id); // retried on the next status check
    }
    return tickets;
  }

  // Confirms with Blokko every QR still pending for the order (the buyer may have switched methods).
  async function checkBlokkoAttempts(order) {
    const attempts = (await store.listAttempts(order.id)).filter((a) => a.status === 'pending' && a.provider === 'blokko').slice(0, 5);
    for (const attempt of attempts) {
      let r;
      try { r = await blokko.getPaymentByMerchantTransactionId(attempt.id); } catch { continue; }
      if (r?.transactionStatus === 'E') {
        const result = await store.markOrderPaid(order.id, {
          provider: 'blokko',
          providerReference: r.transactionId ?? attempt.provider_transaction_id ?? null,
          authorizationId: r.authorizationId ?? null,
          paidAt: toUtcIso(r.completedAt) || new Date(now()).toISOString(),
        });
        await store.updateAttempt(attempt.id, { status: 'paid' });
        return result.order;
      }
      if (attempt.expires_at && Date.parse(attempt.expires_at) < now()) {
        await store.updateAttempt(attempt.id, { status: 'expired' });
        attempt.status = 'expired';
      }
    }
    return order;
  }

  function methodsFor(blokkoList) {
    const byId = new Map((Array.isArray(blokkoList) ? blokkoList : []).map((m) => [String(m.id).toUpperCase(), m]));
    const out = [];
    const push = (id, available, logoUrl = null) => {
      const info = METHOD_INFO[id] || { group: 'crypto', provider: 'blokko', name: id, hint: B('', ''), how: B('', '') };
      out.push({ id, group: info.group, provider: info.provider, name: typeof info.name === 'string' ? B(info.name, info.name) : info.name, hint: info.hint, how: info.how, logoUrl, available });
    };
    push('CARD', cardsLive); // TacPay · BlissCore: production affiliate code (sandbox only outside production)
    push('SPEI', Boolean(bank));
    for (const id of blokkoMethods) if (byId.has(id)) push(id, true, byId.get(id).logoUrl || null);
    return out;
  }

  async function payByCard(order, previous, { card, billing }) {
    if (!cardsLive) throw new CheckoutError('method_unavailable');
    if (previous.length >= MAX_ATTEMPTS) throw new CheckoutError('too_many_attempts', 429);
    if (previous.filter((a) => a.provider === 'tacpay').length >= MAX_CARD_ATTEMPTS) throw new CheckoutError('too_many_card_attempts', 429);
    const since = new Date(now() - CARD_FAILURE_WINDOW_MIN * 60 * 1000).toISOString();
    if ((await store.countFailedCardAttempts(since)) >= CARD_FAILURE_LIMIT) throw new CheckoutError('card_temporarily_unavailable', 503);

    const checked = validateCard(card || {}, { now: new Date(now()), sandbox: cards.sandbox });
    if (checked.error) throw new CheckoutError(CARD_VALIDATION[checked.error] || 'card_invalid');
    const addr = validateBilling(billing || {});
    if (addr.error) throw new CheckoutError(addr.error);

    const pass = await store.getPass(order.pass_id);
    if (order.payment_method !== 'CARD') await store.updateOrder(order.id, { payment_method: 'CARD' });
    const attempt = await store.createAttempt({
      order_id: order.id, provider: 'tacpay', payment_method_id: 'CARD', amount_mxn: order.amount_mxn,
      card_brand: checked.brand, card_last4: checked.last4,
    });

    const result = await cards.charge({
      orderId: attempt.id, // unique per attempt, as BlissCore requires
      amount: Number(order.amount_mxn),
      description: `TIF 2026 · ${pass?.name ?? order.pass_id} x${order.quantity}`,
      card: checked.card,
      customer: { name: order.buyer_name, email: order.buyer_email, phone: order.buyer_phone },
      billing: addr.billing,
    });

    if (result.outcome === 'approved') {
      const paid = await store.markOrderPaid(order.id, {
        provider: 'tacpay', providerReference: result.transactionId, authorizationId: result.authorizationCode, paidAt: new Date(now()).toISOString(),
      });
      await store.updateAttempt(attempt.id, {
        status: 'paid', provider_transaction_id: result.transactionId, authorization_code: result.authorizationCode,
        ...(paid.changed ? {} : { error_code: 'duplicate_payment', error_detail: 'Order was already paid by another method: refund from the BlissCore panel.' }),
      });
      await fulfill(paid.order);
      return { status: 'paid', kind: 'card' };
    }
    if (result.outcome === 'declined') {
      await store.updateAttempt(attempt.id, { status: 'failed', error_code: `card_${result.code}`.slice(0, 60), error_detail: result.message || null });
      throw new CheckoutError(CARD_ERRORS[result.code] || 'card_declined', 402);
    }
    await store.updateAttempt(attempt.id, { status: 'unconfirmed', error_code: `card_${result.code}`.slice(0, 60), error_detail: result.message || null });
    throw new CheckoutError('card_unconfirmed', 502);
  }

  return {
    fulfill,

    // `includePass` adds a hidden product (Whale Tank, internal test) when its direct link asks for it.
    async options({ includePass } = {}) {
      const [listed, rate] = await Promise.all([store.listPasses(), store.currentUsdMxn()]);
      const passes = [...listed];
      if (includePass && !passes.some((p) => p.id === includePass)) {
        const extra = await store.getPass(String(includePass));
        if (extra && extra.on_sale && extra.hidden) passes.push(extra);
      }
      let blokkoList = [];
      try { blokkoList = await blokko.getPaymentMethods(); } catch { blokkoList = []; }
      return {
        rate,
        categories: CATEGORIES,
        countries: countryOptions(),
        invoice: { regimes: TAX_REGIMES.map(([code, name]) => ({ code, name })), uses: CFDI_USES.map(([code, name]) => ({ code, name })) },
        methodGroups: METHOD_GROUPS,
        passes: passes.filter((p) => (Number(p.price_usd) > 0 || p.price_pending) && isAvailable(PRODUCTS[p.id], now(), salesClosedAt)).map((p) => {
          const taxRate = Number(p.tax_rate || 0);
          const pending = p.price_pending === true;
          const fixedMxn = p.price_mxn != null && Number(p.price_mxn) > 0;
          const unit = !pending && rate ? priceOf(p, 1, rate) : null;
          const priceUsd = pending ? null : fixedMxn ? unit?.unitUsd ?? null : Number(p.price_usd);
          return {
            id: p.id,
            name: p.name,
            category: p.category || 'festival',
            pricePending: pending,
            pricedIn: fixedMxn ? 'MXN' : 'USD',
            priceUsd,
            taxRate,
            totalUsd: pending ? null : unit ? unit.amountUsd : round2(Number(p.price_usd) * (1 + taxRate)),
            priceMxn: unit ? unit.amountMxn : null,
            maxQuantity: Math.min(Number(p.max_quantity || MAX_QUANTITY), MAX_QUANTITY),
            issuesTickets: p.issues_tickets !== false,
            content: PRODUCTS[p.id] || null,
          };
        }),
        methods: methodsFor(blokkoList),
      };
    },

    async createOrder(input = {}) {
      // No honeypot: phone and browser AutoFill filled the hidden field and blocked real buyers.
      // Name in parts (first name, paternal and optional maternal surname); `name` kept for older clients.
      const firstName = clean(input.firstName, 60);
      const lastName1 = clean(input.lastName1, 60);
      const lastName2 = clean(input.lastName2, 60);
      const structured = Boolean(firstName || lastName1);
      if (structured && (firstName.length < 2 || lastName1.length < 2)) throw new CheckoutError(firstName.length < 2 ? 'invalid_first_name' : 'invalid_last_name');
      const name = structured ? [firstName, lastName1, lastName2].filter(Boolean).join(' ').slice(0, 120) : clean(input.name, 120);
      const email = clean(input.email, 160).toLowerCase();
      if (input.emailConfirm != null && clean(input.emailConfirm, 160).toLowerCase() !== email) throw new CheckoutError('email_mismatch');
      const phoneResult = normalizePhone(input.phoneCountry, input.phone);
      if (phoneResult.error) throw new CheckoutError('invalid_phone');
      const phone = phoneResult.phone;
      const country = phoneResult.country || clean(input.country, 60) || null;
      const company = clean(input.company, 120) || null;
      const jobTitle = clean(input.jobTitle, 120) || null;
      const invoiceResult = validateInvoice(input.invoice);
      if (invoiceResult.error) throw new CheckoutError(invoiceResult.error);
      const quantity = Number(input.quantity);
      const locale = input.locale === 'en' ? 'en' : 'es';
      if (name.length < 2) throw new CheckoutError('invalid_name');
      if (!EMAIL_RE.test(email)) throw new CheckoutError('invalid_email');
      if (emailDomainOk && !(await emailDomainOk(email))) throw new CheckoutError('invalid_email_domain');
      if (input.acceptTerms !== true) throw new CheckoutError('terms_required');

      const pass = await store.getPass(String(input.passId || ''));
      if (!pass || !pass.on_sale || !(Number(pass.price_usd) > 0)) throw new CheckoutError('pass_unavailable');
      if (pass.price_pending) throw new CheckoutError('price_pending');
      const content = PRODUCTS[pass.id] || {};
      if (!isAvailable(content, now(), salesClosedAt)) throw new CheckoutError('pass_unavailable');
      const fields = content.fields || [];
      const business = {};
      if (fields.includes('businessName')) {
        business.name = clean(input.businessName, 120);
        if (business.name.length < 2) throw new CheckoutError('invalid_business_name');
      }
      if (fields.includes('businessAddress')) {
        business.address = clean(input.businessAddress, 200);
        if (business.address.length < 5) throw new CheckoutError('invalid_business_address');
      }
      if (fields.includes('phone') && !(phone && phone.replace(/\D/g, '').length >= 10)) throw new CheckoutError('invalid_phone');
      let festivalDay = null;
      if (fields.includes('festivalDay')) {
        festivalDay = (content.days || []).find((d) => d.id === String(input.festivalDay || ''))?.id || null;
        if (!festivalDay) throw new CheckoutError('invalid_festival_day');
      }
      const maxQty = Math.min(Number(pass.max_quantity || MAX_QUANTITY), MAX_QUANTITY);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQty) throw new CheckoutError('invalid_quantity');
      // One entry per person (Whale Tank Executive upgrade): passenger lists and wristbands are by name.
      const attendees = fields.includes('attendees') ? validateAttendees(input.attendees, quantity) : null;
      const rate = await store.currentUsdMxn();
      if (!rate) throw new CheckoutError('rate_not_set', 503);

      // Pay-what-you-want products (voluntary contribution): the buyer sets the USD amount within the range.
      const custom = PRODUCTS[pass.id]?.customAmount;
      let priced = pass;
      if (custom) {
        const amount = Math.round(Number(input.amountUsd) * 100) / 100;
        if (quantity !== 1 || !Number.isFinite(amount) || amount < custom.min || amount > custom.max) throw new CheckoutError('invalid_amount');
        priced = { ...pass, price_usd: amount, price_mxn: null, tax_rate: 0 };
      }
      // "+ VAT if invoiced in Mexico": the VAT is added only when the buyer asks for a CFDI.
      if (content.vatIfInvoice && invoiceResult.invoice) priced = { ...priced, tax_rate: content.vatIfInvoice };
      const rawCode = input.promoCode ?? input.attribution?.code;
      // Seller codes count on every product; the discount only applies to the passes in applies_to
      // (mezcal, hotel, etc. keep full price but the sale is credited to the seller).
      const promo = !custom && rawCode ? await resolvePromo(rawCode, null) : null;
      const promoPct = promoPctFor(promo, pass.id);
      const listPrice = promo ? priceOf(priced, quantity, rate) : null;
      if (promo && promoPct) priced = discounted(priced, promoPct);
      const price = priceOf(priced, quantity, rate);
      const a = input.attribution || {};
      const metadata = {};
      if (promo) metadata.promo = { code: promo.code, speaker: promo.speaker_name, percent_off: promoPct, list_amount_mxn: listPrice.amountMxn, discount_mxn: round2(listPrice.amountMxn - price.amountMxn) };
      if (a.ref) metadata.ref = clean(a.ref, 40);
      if (Object.keys(business).length) metadata.business = business;
      if (custom) metadata.custom_amount_usd = price.unitUsd;
      if (structured) metadata.buyer = { first_name: firstName, last_name_1: lastName1, last_name_2: lastName2 || null };
      if (company) metadata.company = company;
      if (jobTitle) metadata.job_title = jobTitle;
      if (invoiceResult.invoice) metadata.invoice = invoiceResult.invoice;
      if (attendees) metadata.attendees = attendees;
      if (festivalDay) metadata.festival_day = festivalDay;
      const order = await store.createOrder({
        pass_id: pass.id,
        quantity,
        unit_price_usd: price.unitUsd,
        tax_usd: price.taxUsd,
        amount_usd: price.amountUsd,
        amount_mxn: price.amountMxn,
        fx_usd_mxn: rate,
        currency: 'MXN',
        buyer_name: name,
        buyer_email: email,
        buyer_phone: phone,
        buyer_country: country,
        locale,
        utm_source: clean(a.utm_source, 120) || null,
        utm_medium: clean(a.utm_medium, 120) || null,
        utm_campaign: clean(a.utm_campaign, 160) || null,
        utm_content: clean(a.utm_content, 160) || null,
        utm_term: clean(a.utm_term, 160) || null,
        gclid: clean(a.gclid, 200) || null,
        fbclid: clean(a.fbclid, 200) || null,
        metadata,
        ...(promo ? { promo_code: promo.code } : {}),
        expires_at: new Date(now() + ORDER_TTL_MINUTES * 60 * 1000).toISOString(),
      });
      return { token: sealOrderToken(order.id, secret, { ttlSeconds: ORDER_TOKEN_TTL, now: now() }), order: summary(order, pass) };
    },

    async pay({ token, methodId, card, billing } = {}) {
      const order = await orderFromToken(token);
      if (order.status === 'paid') return { status: 'paid' };
      if (order.status !== 'pending' || Date.parse(order.expires_at) < now()) throw new CheckoutError('order_expired', 410);
      const method = String(methodId || '').toUpperCase();
      const previous = await store.listAttempts(order.id);
      // A card charge we could not confirm may have gone through: no other payment until it is checked.
      if (previous.some((a) => a.status === 'unconfirmed')) throw new CheckoutError('card_check_pending', 409);

      if (method === 'CARD') return payByCard(order, previous, { card, billing });

      if (method === 'SPEI') {
        if (!bank) throw new CheckoutError('method_unavailable');
        const firstTransfer = !order.transfer_reference;
        const updated = await store.updateOrder(order.id, {
          payment_method: 'SPEI',
          transfer_reference: order.transfer_reference || newTransferReference(),
          expires_at: new Date(now() + TRANSFER_TTL_HOURS * 3600 * 1000).toISOString(),
        });
        if (!updated) throw new CheckoutError('order_expired', 410);
        if (firstTransfer) {
          // First time this order picks a transfer: email the instructions (best effort).
          const pass = await store.getPass(order.pass_id);
          const message = transferEmail({
            locale: order.locale || 'es', name: order.buyer_name, passName: orderPassName(pass, order), quantity: order.quantity,
            transfer: transferInfo(updated), expiresAt: updated.expires_at,
            orderUrl: `${siteUrl}/checkout?t=${encodeURIComponent(sealOrderToken(order.id, secret, { ttlSeconds: ORDER_TOKEN_TTL, now: now() }))}`,
          });
          try { await sendEmail({ ...message, to: order.buyer_email, name: order.buyer_name }, { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL }); } catch {}
        }
        return { status: 'pending', kind: 'transfer', methodId: 'SPEI', transfer: transferInfo(updated), expiresAt: updated.expires_at, amountMxn: Number(updated.amount_mxn) };
      }
      if (!blokkoMethods.includes(method)) throw new CheckoutError('method_not_allowed');

      if (previous.length >= MAX_ATTEMPTS) throw new CheckoutError('too_many_attempts', 429);
      if (order.payment_method !== method) await store.updateOrder(order.id, { payment_method: method });

      const attempt = await store.createAttempt({ order_id: order.id, provider: 'blokko', payment_method_id: method, amount_mxn: order.amount_mxn });
      let response;
      try {
        response = await blokko.createPaymentIntent({
          merchantTransactionId: attempt.id,
          // Blokko rejects a repeated merchantReference (100-DUPLICATED_MERCHANT_REFERENCE) when the buyer
          // switches methods, so each QR carries its own attempt id; the webhook maps it back to the order.
          merchantReference: attempt.id,
          amount: Number(order.amount_mxn).toFixed(2),
          paymentMethodId: method,
        });
      } catch (error) {
        // Keep Blokko's answer (status and message only) so failures can be diagnosed in /admin/blokko.
        const detail = error instanceof BlokkoError
          ? `${error.status} ${typeof error.body === 'object' && error.body ? (error.body.message || error.body.error || JSON.stringify(error.body)) : String(error.body || '')}`.slice(0, 500)
          : String(error?.message || error).slice(0, 500);
        await store.updateAttempt(attempt.id, { status: 'failed', error_code: error instanceof BlokkoError ? `blokko_${error.status}` : 'request_failed', error_detail: detail });
        throw new CheckoutError(error instanceof BlokkoError ? 'payment_provider_error' : 'payment_failed', 502);
      }
      const expiresAt = toUtcIso(response?.expiresAt) || new Date(now() + 3 * 60 * 1000).toISOString();
      await store.updateAttempt(attempt.id, {
        provider_transaction_id: response?.transactionId ?? null,
        qr_url: response?.qrUrl ?? null,
        qr_content: response?.qrContent ?? null,
        expires_at: expiresAt,
      });
      return {
        status: 'pending',
        kind: 'qr',
        attemptId: attempt.id,
        methodId: method,
        qrUrl: response?.qrUrl ?? null,
        qrContent: response?.qrContent ?? null,
        expiresAt,
        amountMxn: Number(response?.totalAmount ?? order.amount_mxn),
        currency: response?.currency ?? 'MXN',
      };
    },

    async status({ token } = {}) {
      let order = await orderFromToken(token);
      const pass = await store.getPass(order.pass_id);
      let attemptInfo = null;
      let cardUnconfirmed = false;

      if (order.status === 'pending') {
        order = await checkBlokkoAttempts(order);
        if (order.status === 'pending') {
          const attempts = await store.listAttempts(order.id);
          cardUnconfirmed = attempts.some((a) => a.status === 'unconfirmed');
          const [latest] = attempts;
          if (latest && latest.status === 'pending' && latest.provider === 'blokko') {
            attemptInfo = { id: latest.id, status: latest.status, methodId: latest.payment_method_id, expiresAt: latest.expires_at, qrUrl: latest.qr_url, qrContent: latest.qr_content };
          }
        }
      }

      let ticketsReady = false;
      let ambassador = null;
      if (order.status === 'paid') {
        const tickets = await fulfill(order); // idempotent: repairs missing tickets or a failed email
        ticketsReady = pass?.issues_tickets === false ? true : tickets.length === order.quantity;
        if (pass?.issues_tickets !== false) {
          const am = await ensureAmbassador(order).catch(() => null);
          // The buyer's own phone, so the confirmation can open their WhatsApp with their link.
          if (am) ambassador = { code: am.code, url: am.url, phone: String(order.buyer_phone || '').replace(/\D/g, '') || null };
        }
      }
      return { ...summary(order, pass), attempt: attemptInfo, cardUnconfirmed, ticketsReady, ambassador };
    },

    async tickets({ token } = {}) {
      const order = await orderFromToken(token);
      if (order.status !== 'paid') throw new CheckoutError('not_paid', 409);
      const pass = await store.getPass(order.pass_id);
      let tickets = await store.listTickets(order.id);
      if (pass?.issues_tickets !== false && tickets.length < order.quantity) tickets = await fulfill(order);
      return {
        passName: orderPassName(pass, order),
        buyerName: order.buyer_name,
        issuesTickets: pass?.issues_tickets !== false,
        category: pass?.category || 'festival',
        quantity: order.quantity,
        orderRef: String(order.id).slice(0, 8).toUpperCase(),
        ambassador: pass?.issues_tickets !== false ? await ambassadorOf(order.buyer_email) : null,
        tickets: tickets.map((t) => ({ seq: t.seq, holder: t.holder_name, status: t.status, code: ticketToken(t.id, secret) })),
      };
    },

    // ---------------------------------------------------------------- admin (behind TICKETING_ADMIN_TOKEN)
    async adminOverview() {
      const [transfers, attempts, invoices] = await Promise.all([store.listTransferOrders(), store.recentAttempts(25), store.listInvoiceOrders ? store.listInvoiceOrders() : []]);
      return {
        invoices: invoices.map((o) => ({ passId: o.pass_id, quantity: o.quantity, amountMxn: Number(o.amount_mxn), buyerName: o.buyer_name, buyerEmail: o.buyer_email, locale: o.locale || 'es', paidAt: o.paid_at, ...o.metadata.invoice })),
        transfers: transfers.map((o) => ({ reference: o.transfer_reference, status: o.status, passId: o.pass_id, quantity: o.quantity, amountMxn: Number(o.amount_mxn), buyerName: o.buyer_name, buyerEmail: o.buyer_email, createdAt: o.created_at, expiresAt: o.expires_at })),
        attempts: attempts.map((a) => ({
          id: a.id,
          method: a.payment_method_id,
          status: a.status,
          amountMxn: Number(a.amount_mxn),
          card: a.card_last4 ? `${a.card_brand || ''} ····${a.card_last4}`.trim() : null,
          reference: a.provider_transaction_id || null,
          error: a.error_code ? `${a.error_code}: ${a.error_detail || ''}` : null,
          createdAt: a.created_at,
        })),
      };
    },

    // Sales admin (retroactive, straight from the orders table). Never returns card numbers: only brand + last 4.
    async adminSales({ from, to } = {}) {
      const iso = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
      const [rows, passes] = await Promise.all([store.listSales({ from: iso(from), to: iso(to) }), store.listAllPasses ? store.listAllPasses() : store.listPasses()]);
      const names = new Map(passes.map((p) => [p.id, p.name]));
      const PROCESSOR = { tacpay: 'TaakPay', blokko: 'Blokko', manual: 'Banco · SPEI' };
      const CHANNEL = {
        CARD: ['Tarjeta', 'Visa / Mastercard'], SPEI: ['Transferencia', 'SPEI · Citibanamex LGM'],
        WALL: ['Cripto', 'Stablecoin USDC / USDT · WalletConnect'], BCLN: ['Cripto', 'Bitcoin · Lightning'], CRPT: ['Cripto', 'Crypto.com'],
        CETS: ['Cripto', 'CETES tokenizados · Solana'], CASH: ['Cripto', 'Bitcoin · Cash App'],
        BTSO: ['Pesos', 'Bitso (saldo pesos o cripto)'], CODI: ['Pesos', 'CoDi · app bancaria'],
        LPIX: ['LatAm', 'PIX · Brasil'], KWCL: ['LatAm', 'Khipu · Chile'],
      };
      return rows.map((o) => {
        const attempts = (o.payment_attempts || []).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        const paidAttempt = attempts.find((a) => a.status === 'paid') || null;
        const card = attempts.find((a) => a.card_last4 && (a.status === 'paid' || o.status !== 'paid')) || null;
        const m = o.metadata || {};
        const shown = paidAttempt || attempts[0] || null;
        const provider = o.provider || shown?.provider || (o.payment_method === 'SPEI' ? 'manual' : null);
        const method = provider === 'manual' ? 'SPEI' : provider === 'tacpay' ? 'CARD' : (shown?.payment_method_id || o.payment_method || null);
        const [kind, channel] = CHANNEL[method] || [method ? 'Otro' : '—', method || '—'];
        return {
          id: o.id,
          status: o.status === 'pending' && o.expires_at && Date.parse(o.expires_at) < now() ? 'expired' : o.status,
          createdAt: o.created_at, paidAt: o.paid_at, refundedAt: o.refunded_at,
          passId: o.pass_id, passName: names.get(o.pass_id) || o.pass_id, quantity: o.quantity,
          amountUsd: Number(o.amount_usd), taxUsd: Number(o.tax_usd || 0), amountMxn: o.amount_mxn != null ? Number(o.amount_mxn) : null, rate: o.fx_usd_mxn != null ? Number(o.fx_usd_mxn) : null,
          provider, processor: PROCESSOR[provider] || '—',
          method, methodLabel: kind, channel, kind,
          paidAttemptId: paidAttempt?.id || null,
          blokkoAttemptId: (paidAttempt?.provider === 'blokko' ? paidAttempt : attempts.find((a) => a.provider === 'blokko'))?.id || null,
          reference: o.provider_reference || paidAttempt?.provider_transaction_id || o.transfer_reference || null,
          authorization: o.provider_authorization || paidAttempt?.authorization_code || null,
          processorOrderId: paidAttempt?.provider === 'tacpay' ? paidAttempt.id : null,
          card: card ? `${card.card_brand || ''} ····${card.card_last4}`.trim() : null,
          transferReference: o.transfer_reference || null,
          attempts: attempts.length,
          lastError: attempts.find((a) => a.error_code)?.error_code || null,
          tickets: (o.tickets || []).length, emailed: Boolean(o.tickets_emailed_at),
          buyerName: o.buyer_name, buyerEmail: o.buyer_email, buyerPhone: o.buyer_phone, country: o.buyer_country,
          company: m.company || null, jobTitle: m.job_title || null, business: m.business || null, invoice: m.invoice || null,
          attendees: m.attendees || null,
          utm: [o.utm_source, o.utm_medium, o.utm_campaign].filter(Boolean).join(' / ') || null, ref: m.ref || null,
          customAmountUsd: m.custom_amount_usd ?? null,
          promoCode: m.promo?.code || null, promoSpeaker: m.promo?.speaker || null, discountMxn: m.promo?.discount_mxn ?? null,
        };
      });
    },

    // Checks a code for the checkout UI: speaker name and discount, no internal data.
    async promo({ code, passId } = {}) {
      const promo = await resolvePromo(code, passId || null);
      return { code: promo.code, speaker: promo.speaker_name, percentOff: Number(promo.percent_off), appliesTo: promo.applies_to || [], passPct: { ...PASS_DISCOUNT_PCT } };
    },

    // Public data for a speaker landing (/s/CODE): no email, goal or revenue.
    async speakerPage({ code } = {}) {
      const promo = await resolvePromo(code, null);
      return { code: promo.code, community: promo.tier === 'Comunidad', campaign: promo.source === 'campaign', name: promo.speaker_name, organization: promo.organization, pillar: promo.pillar, session: promo.session, photo: promo.photo_url, percentOff: Number(promo.percent_off), appliesTo: promo.applies_to || [], passPct: { ...PASS_DISCOUNT_PCT }, vip: Boolean(promo.vip) };
    },

    // Public leaderboard: names, photos and paid tickets only. Tier A / TIF team only if they sold.
    async leaderboard() {
      const { rows } = await challengeData();
      const live = rows.filter((r) => r.active);
      const community = live.filter((r) => r.tier === 'Comunidad' && r.tickets > 0)
        .sort((x, y) => y.tickets - x.tickets).slice(0, 10).map((r) => ({ name: r.speaker_name, tickets: r.tickets }));
      const people = live
        .filter((r) => r.tier !== 'Panel' && r.tier !== 'Comunidad' && r.source !== 'campaign' && (r.goal || r.tickets > 0))
        .sort((x, y) => y.tickets - x.tickets || (y.pct || 0) - (x.pct || 0) || x.sort_order - y.sort_order)
        .slice(0, 15)
        .map((r) => ({ name: r.speaker_name, organization: r.organization, photo: r.photo_url, tier: r.tier, tickets: r.tickets, goal: r.goal, pct: r.pct }));
      const panels = new Map();
      for (const r of live.filter((x) => x.tier === 'Panel' && x.panel && !/por definir/i.test(x.panel))) {
        const p = panels.get(r.panel) || { name: r.panel, members: [], tickets: 0, goal: PANEL_GOAL };
        p.members.push({ name: r.speaker_name, photo: r.photo_url, tickets: r.tickets });
        p.tickets += r.tickets;
        panels.set(r.panel, p);
      }
      const total = rows.reduce((n, r) => n + r.tickets, 0);
      return { updatedAt: new Date(now()).toISOString(), totalTickets: total, people, community, panels: [...panels.values()].map((p) => ({ ...p, pct: Math.round(p.tickets / p.goal * 100) })).sort((a, b) => b.tickets - a.tickets) };
    },

    // Internal report: everything per speaker, for the admin panel and the CSV.
    async adminSpeakers() {
      const { rows } = await challengeData();
      return rows.map((r) => ({ code: r.code, name: r.speaker_name, phone: r.phone || null, source: r.source || 'admin', organization: r.organization, pillar: r.pillar, tier: r.tier, panel: r.panel, email: r.email, session: r.session, active: r.active, percentOff: Number(r.percent_off), appliesTo: r.applies_to, goal: r.goal, tickets: r.tickets, orders: r.orders, pct: r.pct, revenueMxn: r.revenueMxn, courtesies: r.courtesies }));
    },

    // Community sellers (/vende): anyone creates their own code. One code per email; the code is
    // the only thing that ever goes in a URL. Discount and attribution work like speaker codes.
    async createCommunityCode({ name, email, phone, code, website, pillar, holder, clabe, abroad, team } = {}) {
      const payoutInput = { holder, clabe, abroad };
      // `website` (old honeypot) is ignored: iOS AutoFill filled it and blocked real sellers.
      const n = String(name || '').replace(/\s+/g, ' ').trim();
      if (n.length < 3 || n.length > 60 || /https?:|www\.|[<>]/i.test(n)) throw new CheckoutError('invalid_name');
      const mail = String(email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(mail) || mail.length > 120) throw new CheckoutError('invalid_email');
      if (emailDomainOk && !(await emailDomainOk(mail))) throw new CheckoutError('invalid_email_domain');
      const tel = String(phone || '').replace(/[^\d+]/g, '').slice(0, 20);
      if (tel.replace(/\D/g, '').length < 8) throw new CheckoutError('invalid_phone');
      // The code is generated by the system (first name + 3 random digits, e.g. ANA482); what the person types is ignored.
      const payout = payoutRow(payoutInput);
      const mine = await store.findPromoByEmail(mail);
      if (mine) throw new CheckoutError('email_has_code', 409);
      // Open sign-up stays on (Iván, Dec 5): anyone can create a code here; buyers also get one automatically.
      const PILLARS = { all: null, party: 'Fiesta', talks: 'Charlas', networking: 'Networking', regen: 'Regeneración' };
      // Signed up from a VIP's team link (/vende/CODE or /vende?team=CODE): credit that VIP. An invalid link is ignored, never an error.
      const vip = team ? await store.getPromoCode(normCode(team)).catch(() => null) : null;
      const recruitedBy = vip && vip.active && vip.vip ? vip.code : null;
      const row = await mintSellerCode(n, { email: mail, phone: tel, source: 'self-serve', pillar: PILLARS[pillar] ?? null, ...(recruitedBy ? { recruited_by: recruitedBy } : {}) });
      await store.createPayoutInfo({ code: row.code, ...payout });
      return { code: row.code, name: row.speaker_name, percentOff: Number(row.percent_off), url: ambassadorUrl(row.code), recruitedBy };
    },

    // Sellers who signed up before bank details were asked: they add them once with their email.
    // Changes after that go through the team (WhatsApp), so nobody can redirect someone else's commissions.
    async savePayoutInfo({ token, holder, clabe, abroad } = {}) {
      const sess = sellerSession(token);
      if (!sess.full) throw new CheckoutError('verify_email_required', 403); // bank details only after the emailed code
      const mail = sess.email;
      if (!EMAIL_RE.test(mail) || mail.length > 120) throw new CheckoutError('invalid_email');
      const payout = payoutRow({ holder, clabe, abroad });
      const row = await store.findPromoByEmail(mail);
      if (!row) throw new CheckoutError('code_not_found', 404);
      if (await store.getPayoutInfo(row.code)) throw new CheckoutError('payout_exists', 409);
      try { await store.createPayoutInfo({ code: row.code, ...payout }); }
      catch (e) { if (e?.status === 409 || /duplicate|23505/.test(String(e?.message))) throw new CheckoutError('payout_exists', 409); throw e; }
      return { code: row.code, saved: true };
    },

    // Seller dashboard login (/vendedor): a 6-digit code by email, then a 30-day session token.
    async sellerLoginRequest({ email, lang } = {}) {
      const mail = String(email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(mail) || mail.length > 120) throw new CheckoutError('invalid_email');
      const row = await store.findPromoByEmail(mail);
      if (!row) throw new CheckoutError('code_not_found', 404);
      const t = now();
      const recent = (await store.listSellerLoginCodes(mail, new Date(t - 60 * 60 * 1000).toISOString())).filter((r) => r.code_hash !== 'fail');
      if (recent.length >= 5) throw new CheckoutError('too_many_codes', 429);
      if (recent[0] && t - Date.parse(recent[0].created_at) < 45 * 1000) throw new CheckoutError('wait_code', 429);
      const code = String(randomInt(0, 1000000)).padStart(6, '0');
      await store.createSellerLoginCode({ email: mail, code_hash: loginHash(mail, code), created_at: new Date(t).toISOString(), expires_at: new Date(t + 15 * 60 * 1000).toISOString() });
      const en = lang === 'en';
      const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;background:#0b0b0b;color:#f2f1ea;border-radius:16px"><p style="font-size:13px;letter-spacing:.12em;color:#ff7a1a;margin:0 0 12px">TULUM INNOVATION FEST</p><h1 style="font-size:22px;margin:0 0 14px">${en ? 'Your access code' : 'Tu código de acceso'}</h1><p style="margin:0 0 18px;color:#cfcfc7">${en ? 'Use it to open your seller dashboard. It expires in 15 minutes.' : 'Úsalo para entrar a tu panel de vendedor. Vence en 15 minutos.'}</p><p style="font-size:34px;letter-spacing:.3em;font-weight:700;margin:0 0 18px;color:#fff">${code}</p><p style="font-size:12px;color:#8a8a84;margin:0">${en ? 'If you did not ask for it, ignore this email.' : 'Si no lo pediste, ignora este correo.'}</p></div>`;
      const text = `${en ? 'Your TIF seller dashboard code' : 'Tu código del panel de vendedor TIF'}: ${code}\n${en ? 'It expires in 15 minutes.' : 'Vence en 15 minutos.'}`;
      const sent = await sendEmail({ to: mail, name: '', subject: en ? `${code} · your TIF seller access` : `${code} · tu acceso de vendedor TIF`, html, text }, { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL }).catch(() => ({ sent: false }));
      if (!sent?.sent) throw new CheckoutError('email_failed', 502);
      return { sent: true };
    },

    // Simple login: email + the seller's own code (view only; bank details still need the emailed code).
    async sellerLoginByCode({ email, sellerCode } = {}) {
      const mail = String(email || '').trim().toLowerCase();
      const code = normCode(sellerCode);
      if (!EMAIL_RE.test(mail) || mail.length > 120) throw new CheckoutError('invalid_email');
      if (code.length < 3) throw new CheckoutError('invalid_seller_code');
      const t = now();
      const fails = (await store.listSellerLoginCodes(mail, new Date(t - 60 * 60 * 1000).toISOString())).filter((r) => r.code_hash === 'fail');
      if (fails.length >= 10) throw new CheckoutError('too_many_attempts', 429);
      const row = await store.getPromoCode(code);
      if (!row || String(row.email || '').toLowerCase() !== mail) {
        await store.createSellerLoginCode({ email: mail, code_hash: 'fail', created_at: new Date(t).toISOString(), expires_at: new Date(t).toISOString(), used_at: new Date(t).toISOString() });
        throw new CheckoutError('login_mismatch', 401);
      }
      return { token: sealOrderToken(`sellerv:${mail}|${row.code}`, secret, { ttlSeconds: 30 * 24 * 60 * 60, now: t }) };
    },

    async sellerLoginVerify({ email, code } = {}) {
      const mail = String(email || '').trim().toLowerCase();
      const c = String(code || '').replace(/\D/g, '');
      if (!EMAIL_RE.test(mail) || c.length !== 6) throw new CheckoutError('invalid_login_code');
      const t = now();
      const [last] = (await store.listSellerLoginCodes(mail, new Date(t - 60 * 60 * 1000).toISOString())).filter((r) => r.code_hash !== 'fail');
      if (!last || last.used_at || Date.parse(last.expires_at) < t || last.attempts >= 5) throw new CheckoutError('login_code_expired', 401);
      const a = Buffer.from(loginHash(mail, c)), b = Buffer.from(String(last.code_hash));
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        await store.updateSellerLoginCode(last.id, { attempts: last.attempts + 1 });
        throw new CheckoutError('invalid_login_code', 401);
      }
      await store.updateSellerLoginCode(last.id, { used_at: new Date(t).toISOString() });
      return { token: sealOrderToken(`seller:${mail}`, secret, { ttlSeconds: 30 * 24 * 60 * 60, now: t }) };
    },

    // /vende "I already have a code": the seller finds their link and sales with the email they used.
    async myCode({ token } = {}) {
      const sess = sellerSession(token);
      const mail = sess.email;
      if (!EMAIL_RE.test(mail) || mail.length > 120) throw new CheckoutError('invalid_email');
      const found = await store.findPromoByEmail(mail);
      // Paused codes (e.g. all of them once sales closed) still let the seller see sales and commission.
      if (!found) throw new CheckoutError('code_not_found', 404);
      const { rows } = await challengeData();
      // Some emails own several codes (one per ticket bought): show the one with sales, then payout details.
      const mine = rows.filter((x) => String(x.email || '').toLowerCase() === mail);
      const best = mine.sort((a, b) => (b.orders || 0) - (a.orders || 0) || (b.tickets || 0) - (a.tickets || 0))[0];
      const chosen = sess.code && mine.find((x) => x.code === sess.code);
      const row = chosen ? { code: chosen.code } : best ? { code: best.code } : found;
      const r = rows.find((x) => x.code === row.code) || { tickets: 0, orders: 0, buyers: 0 };
      const hasPayout = Boolean(await store.getPayoutInfo(row.code));
      const unlocked = Boolean(r.vip) || (r.buyers || 0) >= NETWORK_UNLOCK_BUYERS;
      const out = { code: row.code, name: row.speaker_name, url: ambassadorUrl(row.code), tickets: r.tickets, orders: r.orders, buyers: r.buyers || 0, hasPayout, vip: Boolean(r.vip),
        commissionPct: r.commission_pct != null ? Number(r.commission_pct) : SELLER_COMMISSION_PCT, network: { unlocked, needBuyers: Math.max(0, NETWORK_UNLOCK_BUYERS - (r.buyers || 0)), pct: VIP_OVERRIDE_PCT } };
      const team = rows.filter((x) => x.recruited_by === row.code);
      // Commission summary, same math as /admin/vendedores: own % + 5% network override, minus payouts logged.
      const pct = r.commission_pct != null ? Number(r.commission_pct) : null;
      const own = pct != null ? round2((r.revenueMxn || 0) * pct / 100) : 0;
      const teamRevenue = round2(team.reduce((n, x) => n + (x.revenueMxn || 0), 0));
      const override = unlocked ? round2(teamRevenue * VIP_OVERRIDE_PCT / 100) : 0;
      const payouts = (await store.listPromoPayouts()).filter((p) => p.code === row.code);
      const paidMxn = round2(payouts.reduce((n, p) => n + Number(p.amount_mxn), 0));
      const earnedMxn = round2(own + override);
      out.earnings = { pct, ownMxn: own, networkMxn: override, earnedMxn, paidMxn, pendingMxn: Math.max(0, round2(earnedMxn - paidMxn)),
        payouts: payouts.map((p) => ({ amountMxn: Number(p.amount_mxn), at: p.created_at })) };
      if (r.vip || team.length) {
        out.team = { url: ambassadorUrl(row.code), ambassadors: team.length, selling: team.filter((x) => x.orders > 0).length, tickets: team.reduce((n, x) => n + x.tickets, 0), orders: team.reduce((n, x) => n + x.orders, 0) };
      }
      out.verified = sess.full;
      return out;
    },

    // Seller control (/admin/vendedores): commission per code and a manual payout log.
    async adminSellers() {
      const [{ rows }, payouts, infos] = await Promise.all([challengeData(), store.listPromoPayouts(), store.listPayoutInfo ? store.listPayoutInfo() : []]);
      const info = new Map((infos || []).map((i) => [i.code, i]));
      const paid = new Map();
      for (const p of payouts) paid.set(p.code, round2((paid.get(p.code) || 0) + Number(p.amount_mxn)));
      const names = new Map(rows.map((r) => [r.code, r.speaker_name]));
      const team = new Map();
      for (const r of rows) {
        if (!r.recruited_by) continue;
        const t = team.get(r.recruited_by) || { size: 0, tickets: 0, revenueMxn: 0 };
        t.size += 1; t.tickets += r.tickets; t.revenueMxn = round2(t.revenueMxn + r.revenueMxn);
        team.set(r.recruited_by, t);
      }
      return {
        sellers: rows.map((r) => {
          const pct = r.commission_pct != null ? Number(r.commission_pct) : null;
          const own = pct != null ? round2(r.revenueMxn * pct / 100) : 0;
          const t = team.get(r.code) || { size: 0, tickets: 0, revenueMxn: 0 };
          // Network 5%: VIPs, and any ambassador once 2 different people bought with their link.
          const unlocked = Boolean(r.vip) || (r.buyers || 0) >= NETWORK_UNLOCK_BUYERS;
          const override = unlocked ? round2(t.revenueMxn * VIP_OVERRIDE_PCT / 100) : 0;
          const earned = round2(own + override);
          const paidOut = paid.get(r.code) || 0;
          return { code: r.code, name: r.speaker_name, organization: r.organization, tier: r.tier, source: r.source || 'admin', email: r.email, phone: r.phone || null,
            active: r.active, tickets: r.tickets, orders: r.orders, revenueMxn: r.revenueMxn, commissionPct: pct, ownCommissionMxn: own,
            vip: Boolean(r.vip), recruitedBy: r.recruited_by || null, recruiterName: r.recruited_by ? names.get(r.recruited_by) || null : null,
            buyers: r.buyers || 0, networkUnlocked: unlocked,
            teamSize: t.size, teamTickets: t.tickets, teamRevenueMxn: t.revenueMxn, overridePct: unlocked ? VIP_OVERRIDE_PCT : null, overrideMxn: override,
            earnedMxn: earned, paidMxn: paidOut, pendingMxn: Math.max(0, round2(earned - paidOut)), createdAt: r.created_at || null, owner: r.owner || null,
            payout: info.has(r.code) ? { holder: info.get(r.code).holder_name, clabe: info.get(r.code).clabe || null, bank: info.get(r.code).clabe ? clabeBank(info.get(r.code).clabe) : null, abroadDetails: info.get(r.code).abroad_details || null } : null };
        }),
        payouts: payouts.map((p) => ({ code: p.code, amountMxn: Number(p.amount_mxn), note: p.note || null, createdAt: p.created_at })),
      };
    },

    async setCommission({ code, tier, pct } = {}) {
      const v = pct === null || pct === '' ? null : Number(pct);
      if (v !== null && !(v >= 0 && v <= 50)) throw new CheckoutError('invalid_commission');
      if (tier) {
        const codes = (await store.listPromoCodes()).filter((c) => c.tier === tier);
        for (const c of codes) await store.updatePromoCode(c.code, { commission_pct: v });
        return { updated: codes.length, pct: v };
      }
      const row = await store.updatePromoCode(normCode(code), { commission_pct: v });
      if (!row) throw new CheckoutError('promo_invalid', 404);
      return { updated: 1, code: row.code, pct: v };
    },

    async recordPayout({ code, amountMxn, note } = {}) {
      const c = normCode(code);
      const amount = round2(Number(amountMxn));
      if (!(amount > 0)) throw new CheckoutError('invalid_amount');
      const { sellers } = await this.adminSellers();
      const s = sellers.find((x) => x.code === c);
      if (!s) throw new CheckoutError('promo_invalid', 404);
      if (amount > s.pendingMxn + 0.5) throw new CheckoutError('amount_above_pending');
      await store.createPromoPayout({ code: c, amount_mxn: amount, note: String(note || '').slice(0, 200) || null });
      return { code: c, amountMxn: amount, pendingMxn: Math.max(0, round2(s.pendingMxn - amount)) };
    },

    async adminCreateSeller({ name, code, email, phone, commissionPct, vip, recruiter, owner } = {}) {
      const n = String(name || '').replace(/\s+/g, ' ').trim();
      if (n.length < 2 || n.length > 60) throw new CheckoutError('invalid_name');
      const c = normCode(code || n.normalize('NFD').replace(/[̀-ͯ]/g, '').split(' ')[0] + '10');
      if (c.length < 3 || c.length > 16) throw new CheckoutError('code_length');
      if (await store.getPromoCode(c)) throw new CheckoutError('code_taken', 409);
      const mail = String(email || '').trim().toLowerCase();
      if (mail && !EMAIL_RE.test(mail)) throw new CheckoutError('invalid_email');
      const pct = commissionPct === '' || commissionPct == null ? SELLER_COMMISSION_PCT : Number(commissionPct);
      if (pct !== null && !(pct >= 0 && pct <= 50)) throw new CheckoutError('invalid_commission');
      let boss = null;
      if (normCode(recruiter)) {
        boss = await store.getPromoCode(normCode(recruiter));
        if (!boss) throw new CheckoutError('recruiter_not_found', 404);
        if (!boss.vip) throw new CheckoutError('recruiter_not_vip');
      }
      let row;
      try {
        row = await store.createPromoCode({ code: c, speaker_name: n, email: mail || null, phone: String(phone || '').replace(/[^\d+]/g, '').slice(0, 20) || null, tier: 'Comunidad', source: 'admin', percent_off: 10, applies_to: ['general-access', 'executive-pass'], active: true, sort_order: 1000, commission_pct: pct, ...(vip === true ? { vip: true } : {}), ...(boss ? { recruited_by: boss.code } : {}), ...(owner ? { owner } : {}) });
      } catch (e) {
        if (e?.status === 409 || /duplicate|23505/.test(String(e?.message))) throw new CheckoutError('code_taken', 409);
        throw e;
      }
      return { code: row.code, name: row.speaker_name, url: ambassadorUrl(row.code), vip: Boolean(row.vip), teamUrl: row.vip ? `${siteUrl}/vende/${row.code}` : null };
    },

    // ── Partner panel (/socios) ──────────────────────────────────────────────────────────────────────
    // A partner (team lead) sees affiliates in their scope and creates new affiliate links at the standard
    // commission. No payouts, commission changes, switches, buyer data or bank data.
    async partnerView(partner) {
      const [{ sellers }, paidOrders, passes] = await Promise.all([this.adminSellers(), store.listPromoPaidOrders(), store.listAllPasses ? store.listAllPasses() : store.listPasses()]);
      const community = sellers.filter((x) => x.tier === 'Comunidad');
      // "own": the codes the partner created or was given, plus whoever signed up through the team link of one of their VIPs.
      const owned = new Set(community.filter((x) => x.owner === partner.slug).map((x) => x.code));
      const mine = community.filter((x) => partner.scope === 'all' || owned.has(x.code) || (x.recruitedBy && owned.has(x.recruitedBy)));
      const codes = new Set(mine.map((x) => x.code));
      const names = new Map(passes.map((p) => [p.id, p.name]));
      const list = mine.map((x) => {
        const own = x.owner === partner.slug;
        return { code: x.code, name: x.name, url: ambassadorUrl(x.code), active: x.active, mine: own, owner: x.owner,
          phone: own || partner.scope === 'all' ? x.phone : null, tickets: x.tickets, orders: x.orders, revenueMxn: x.revenueMxn,
          commissionPct: x.commissionPct, earnedMxn: x.earnedMxn, paidMxn: x.paidMxn, pendingMxn: x.pendingMxn, hasPayoutInfo: Boolean(x.payout), createdAt: x.createdAt,
          vip: x.vip, teamUrl: x.vip ? `${siteUrl}/vende/${x.code}` : null, recruitedBy: x.recruitedBy, recruiterName: x.recruiterName,
          teamSize: x.teamSize, teamTickets: x.teamTickets, teamRevenueMxn: x.teamRevenueMxn, overrideMxn: x.overrideMxn,
          canEdit: own || partner.scope === 'all' };
      });
      const orders = paidOrders.filter((o) => codes.has(o.promo_code))
        .sort((a, b) => ((a.paid_at || '') < (b.paid_at || '') ? 1 : -1)).slice(0, 200)
        .map((o) => ({ paidAt: o.paid_at, code: o.promo_code, product: names.get(o.pass_id) || o.pass_id, quantity: o.quantity, amountMxn: Number(o.amount_mxn || 0) }));
      const sum = (k) => round2(list.reduce((n, x) => n + (Number(x[k]) || 0), 0));
      return {
        partner: { name: partner.name, scope: partner.scope },
        commissionPct: SELLER_COMMISSION_PCT, percentOff: 10, vipOverridePct: VIP_OVERRIDE_PCT,
        totals: { affiliates: list.length, vips: list.filter((x) => x.vip).length, selling: list.filter((x) => x.orders > 0).length, tickets: sum('tickets'), revenueMxn: sum('revenueMxn'), earnedMxn: sum('earnedMxn'), paidMxn: sum('paidMxn'), pendingMxn: sum('pendingMxn') },
        sellers: list, orders,
      };
    },

    // Partners create Sales Ambassadors or VIP Ambassadors (who activate their own team with /vende/CODE).
    // An ambassador can go straight into the team of a VIP the partner manages.
    async partnerCreateSeller(partner, { name, code, email, phone, vip, recruiter } = {}) {
      let boss = null;
      if (normCode(recruiter)) {
        boss = await store.getPromoCode(normCode(recruiter));
        if (!boss || !(partner.scope === 'all' || boss.owner === partner.slug)) throw new CheckoutError('recruiter_not_found', 404);
      }
      return this.adminCreateSeller({ name, code, email, phone, commissionPct: SELLER_COMMISSION_PCT, owner: partner.slug, vip: vip === true, recruiter: boss ? boss.code : undefined });
    },

    // Turn VIP on/off for a code the partner manages (the 5% follows the VIP flag).
    async partnerSetVip(partner, { code, vip } = {}) {
      const row = await store.getPromoCode(normCode(code));
      if (!row || row.tier !== 'Comunidad' || !(partner.scope === 'all' || row.owner === partner.slug)) throw new CheckoutError('not_allowed', 403);
      const out = await this.setVip({ code: row.code, vip: vip === true });
      return { ...out, teamUrl: out.vip ? `${siteUrl}/vende/${out.code}` : null };
    },

    // Private partner pages: a tailored brief (talk, Whale Tank, brand). Only known pages, short text answers.
    async savePartnerBrief({ slug, answers } = {}) {
      const sl = String(slug || '');
      if (!BRIEF_PAGES.has(sl)) throw new CheckoutError('invalid_brief', 400);
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new CheckoutError('invalid_brief', 400);
      if (String(answers.website_hp ?? '').trim()) return { saved: true, answers: 0 }; // honeypot: bots get a silent success
      const clean = {};
      for (const [k, v] of Object.entries(answers).slice(0, 60)) {
        if (!/^[a-z0-9_]{1,40}$/.test(k)) continue;
        const val = Array.isArray(v) ? v.slice(0, 20).map((x) => String(x).slice(0, 120)).join(', ') : String(v ?? '');
        const t = val.replace(/\u0000/g, '').trim().slice(0, 3000);
        if (t) clean[k] = t;
      }
      if (Object.keys(clean).length < 2) throw new CheckoutError('brief_empty', 400);
      await store.createPartnerBrief({ slug: sl, answers: clean });
      // Heads-up to the team inbox; the answers themselves stay in the admin (/admin/briefs).
      if (sl === 'terminal-va') {
        const e = (s) => String(s || '').replace(/[<>&]/g, '');
        const lines = [['Negocio', clean.business], ['Tipo', clean.type], ['Contacto', clean.name], ['Correo', clean.email], ['WhatsApp', clean.whatsapp], ['Zona', clean.zone], ['Terminales', clean.terminals], ['Comentarios', clean.notes]].filter(([, v]) => v);
        for (const to of BRIEF_NOTIFY) try {
          await sendEmail({ to, name: 'Tulum Innovation Fest', subject: `Nueva solicitud de terminal VA · ${e(clean.business) || 'sin nombre'}`,
            html: `<p>Nueva solicitud de terminal VA desde tuluminnovationfest.com/terminal:</p><ul>${lines.map(([k, v]) => `<li><b>${k}:</b> ${e(v)}</li>`).join('')}</ul><p>También está en <a href="${siteUrl}/admin/briefs">${siteUrl}/admin/briefs</a>.</p>`,
            text: `Nueva solicitud de terminal VA:\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nTambién en ${siteUrl}/admin/briefs` },
          { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL });
          } catch {}
        return { saved: true, answers: Object.keys(clean).length };
      }
      for (const to of BRIEF_NOTIFY) try {
        await sendEmail({ to, name: 'Tulum Innovation Fest', subject: `Nuevo brief · ${BRIEF_PAGES.get(sl)}`,
          html: `<p>${BRIEF_PAGES.get(sl)} respondió su brief (${Object.keys(clean).length} respuestas).</p><p>Léelo en <a href="${siteUrl}/admin/briefs">${siteUrl}/admin/briefs</a>.</p>`,
          text: `${BRIEF_PAGES.get(sl)} respondió su brief (${Object.keys(clean).length} respuestas). Léelo en ${siteUrl}/admin/briefs` },
        { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL });
      } catch {}
      return { saved: true, answers: Object.keys(clean).length };
    },

    async adminPartnerBriefs() {
      const rows = await store.listPartnerBriefs();
      return { briefs: rows.map((r) => ({ id: r.id, slug: r.slug, page: BRIEF_PAGES.get(r.slug) || r.slug, answers: r.answers, createdAt: r.created_at })) };
    },

    // Admin side of the partner panel: who has access and which affiliates each one manages.
    async adminPartners() {
      const [partners, codes] = await Promise.all([store.listPartners(), store.listPromoCodes()]);
      const count = new Map();
      for (const c of codes) if (c.owner) count.set(c.owner, (count.get(c.owner) || 0) + 1);
      return { partners: partners.map((p) => ({ slug: p.slug, name: p.name, scope: p.scope, active: p.active, affiliates: count.get(p.slug) || 0, createdAt: p.created_at, lastSeenAt: p.last_seen_at || null })) };
    },

    async adminCreatePartner({ name, scope, tokenHash } = {}) {
      const n = String(name || '').replace(/\s+/g, ' ').trim();
      if (n.length < 2 || n.length > 60) throw new CheckoutError('invalid_name');
      const sc = ['all', 'whale'].includes(scope) ? scope : 'own';
      const base = n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'socio';
      const existing = new Set((await store.listPartners()).map((p) => p.slug));
      let slug = base; for (let i = 2; existing.has(slug); i++) slug = `${base}-${i}`;
      const row = await store.createPartner({ slug, name: n, scope: sc, token_hash: tokenHash, active: true });
      return { slug: row.slug, name: row.name, scope: row.scope };
    },

    async adminUpdatePartner({ slug, scope, active, tokenHash } = {}) {
      const patch = {};
      if (scope !== undefined) patch.scope = ['all', 'whale'].includes(scope) ? scope : 'own';
      if (active !== undefined) patch.active = active === true;
      if (tokenHash) { patch.token_hash = tokenHash; patch.active = true; }
      const row = await store.updatePartner(String(slug || ''), patch);
      if (!row) throw new CheckoutError('partner_not_found', 404);
      return { slug: row.slug, name: row.name, scope: row.scope, active: row.active };
    },

    async setSellerOwner({ code, owner } = {}) {
      const o = String(owner || '').trim() || null;
      if (o && !(await store.listPartners()).some((p) => p.slug === o)) throw new CheckoutError('partner_not_found', 404);
      const row = await store.updatePromoCode(normCode(code), { owner: o });
      if (!row) throw new CheckoutError('promo_invalid', 404);
      return { code: row.code, owner: row.owner || null };
    },

    // VIP Ambassador: the team marks who can activate ambassadors (5% override on their direct team's sales).
    async setVip({ code, vip } = {}) {
      const row = await store.updatePromoCode(normCode(code), { vip: vip === true });
      if (!row) throw new CheckoutError('promo_invalid', 404);
      return { code: row.code, vip: Boolean(row.vip) };
    },

    // Links an ambassador to the VIP who activated them (or unlinks with an empty recruiter).
    async setRecruiter({ code, recruiter } = {}) {
      const c = normCode(code), v = normCode(recruiter);
      if (!(await store.getPromoCode(c))) throw new CheckoutError('promo_invalid', 404);
      if (v) {
        if (v === c) throw new CheckoutError('recruiter_self');
        const boss = await store.getPromoCode(v);
        if (!boss) throw new CheckoutError('recruiter_not_found', 404);
        if (!boss.vip) throw new CheckoutError('recruiter_not_vip');
      }
      const row = await store.updatePromoCode(c, { recruited_by: v || null });
      return { code: row.code, recruitedBy: row.recruited_by || null };
    },

    async setPromoActive({ code, active } = {}) {
      const c = normCode(code);
      const row = await store.updatePromoCode(c, { active: active === true });
      if (!row) throw new CheckoutError('promo_invalid', 404);
      return { code: row.code, active: row.active };
    },

    // Settles a card attempt left 'unconfirmed' after checking the BlissCore panel.
    async resolveCard({ attemptId, charged, reference } = {}) {
      const attempt = await store.getAttempt(String(attemptId || ''));
      if (!attempt || attempt.provider !== 'tacpay') throw new CheckoutError('attempt_not_found', 404);
      if (attempt.status !== 'unconfirmed') throw new CheckoutError('attempt_not_unconfirmed', 409);
      if (charged !== true) {
        await store.updateAttempt(attempt.id, { status: 'failed', error_detail: `${attempt.error_detail || ''} · not charged (admin)`.slice(0, 500) });
        return { attemptId: attempt.id, status: 'failed' };
      }
      const ref = clean(reference, 80) || attempt.id;
      const result = await store.markOrderPaid(attempt.order_id, { provider: 'tacpay', providerReference: ref, paidAt: new Date(now()).toISOString() });
      await store.updateAttempt(attempt.id, { status: 'paid', provider_transaction_id: ref === attempt.id ? null : ref });
      await fulfill(result.order);
      return { attemptId: attempt.id, status: 'paid', alreadyPaid: !result.changed };
    },

    async confirmTransfer({ reference } = {}) {
      const order = await store.getOrderByTransferReference(String(reference || '').trim().toUpperCase());
      if (!order) throw new CheckoutError('order_not_found', 404);
      const result = await store.markOrderPaid(order.id, { provider: 'manual', providerReference: order.transfer_reference, paidAt: new Date(now()).toISOString() });
      await fulfill(result.order);
      return { reference: order.transfer_reference, alreadyPaid: !result.changed, buyerEmail: order.buyer_email };
    },
  };
}
