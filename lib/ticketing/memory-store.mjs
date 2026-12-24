// In-memory store used by tests and local runs. Production uses the Supabase store
// (same method names) so the webhook logic does not change.

import { randomUUID } from 'node:crypto';

export function createMemoryStore({ orders = [], passes = [], rate = null, promoCodes = [] } = {}) {
  const promos = new Map(promoCodes.map((c) => [c.code, { active: true, percent_off: 10, applies_to: ['general-access', 'executive-pass'], ...c }]));
  const state = {
    orders: new Map(orders.map((o) => [o.id, { status: 'pending', ...o }])),
    nonces: new Set(),
    events: [],
    passes: new Map(passes.map((p) => [p.id, { on_sale: true, ...p }])),
    attempts: [],
    tickets: [],
    rate,
  };
  return {
    state,
    async claimNonce(nonce) {
      if (state.nonces.has(nonce)) return false;
      state.nonces.add(nonce);
      return true;
    },
    async releaseNonce(nonce) {
      state.nonces.delete(nonce);
    },
    async recordPaymentEvent(record) {
      state.events.push(record);
    },
    async findOrderForBlokkoEvent(event) {
      for (const order of state.orders.values()) {
        if (event.merchantReference && order.id === event.merchantReference) return order;
        const attempt = state.attempts.find((a) => [event.merchantReference, event.merchantTransactionId].includes(a.id) || (event.transactionUuid && a.provider_transaction_id === event.transactionUuid));
        if (attempt && attempt.order_id === order.id) return order;
        if (event.merchantId && order.id === event.merchantId) return order;
        if (event.invoiceNumber && order.blokkoInvoiceNumber === event.invoiceNumber) return order;
        if (order.blokkoTransactionUuid && order.blokkoTransactionUuid === event.transactionUuid) return order;
      }
      return null;
    },
    async markOrderPaid(orderId, info) {
      const order = state.orders.get(orderId);
      if (!order) throw new Error(`Order ${orderId} not found`);
      if (order.status === 'paid') return { changed: false, order };
      Object.assign(order, { status: 'paid', ...info, provider_reference: order.provider_reference ?? info.providerReference ?? null, paid_at: info.paidAt ?? new Date().toISOString() });
      return { changed: true, order };
    },
    async currentUsdMxn() { return state.rate; },
    async listPasses() { return [...state.passes.values()].filter((p) => p.on_sale && !p.hidden); },
    async getPass(id) { return state.passes.get(id) ?? null; },
    async getPromoCode(code) { return promos.get(code) ?? null; },
    async listPromoCodes() { return [...promos.values()]; },
    async getPartnerByHash(hash) { return [...(state.partners || new Map()).values()].find((p) => p.token_hash === hash) ?? null; },
    async listPartners() { return [...(state.partners || new Map()).values()].map(({ token_hash, ...p }) => p); },
    async createPartner(row) { state.partners = state.partners || new Map(); if (state.partners.has(row.slug)) { const e = new Error('duplicate'); e.status = 409; throw e; } const p = { active: true, scope: 'own', created_at: new Date().toISOString(), ...row }; state.partners.set(p.slug, p); return p; },
    async updatePartner(slug, patch) { const p = (state.partners || new Map()).get(slug); if (!p) return null; Object.assign(p, patch); return p; },
    async createPromoCode(row) { if (promos.has(row.code)) { const e = new Error('duplicate'); e.status = 409; throw e; } const c = { active: true, percent_off: 10, applies_to: ['general-access', 'executive-pass'], sort_order: 0, ...row }; promos.set(c.code, c); return c; },
    async listPromoPayouts() { return [...(state.payouts || [])]; },
    async getPayoutInfo(code) { return (state.payoutInfo || new Map()).get(code) ?? null; },
    async listPayoutInfo() { return [...(state.payoutInfo || new Map()).values()]; },
    async listWhaleStartups() { return [...(state.whaleStartups || new Map()).values()].sort((x, y) => x.sort_order - y.sort_order || x.name.localeCompare(y.name)); },
    async upsertWhaleStartup(row) { state.whaleStartups = state.whaleStartups || new Map(); const r = { active: true, sort_order: 0, founder: null, website: null, logo: null, onepager: null, ...(state.whaleStartups.get(row.slug) || {}), ...row }; state.whaleStartups.set(r.slug, r); return r; },
    async createWhaleVote(row) { state.whaleVotes = state.whaleVotes || []; if (state.whaleVotes.some((v) => v.email === row.email || v.phone === row.phone)) { const e = new Error('duplicate key 23505'); e.status = 409; e.code = '23505'; throw e; } const r = { id: `00000000-0000-4000-8000-${String(state.whaleVotes.length + 1).padStart(12, '0')}`, voided: false, created_at: new Date().toISOString(), ...row }; state.whaleVotes.push(r); return r; },
    async upsertWaitlist2027(row) { state.wl = state.wl || []; const i = state.wl.findIndex((r) => r.email === row.email); const r = { id: `wl-${state.wl.length + 1}`, created_at: new Date().toISOString(), ...(i >= 0 ? state.wl[i] : {}), ...row }; if (i >= 0) state.wl[i] = r; else state.wl.push(r); return r; },
    async listWaitlist2027() { return [...(state.wl || [])].reverse(); },
    async createSellerLoginCode(row) { state.lc = state.lc || []; const r = { id: `lc-${state.lc.length + 1}`, attempts: 0, used_at: null, created_at: new Date().toISOString(), ...row }; state.lc.push(r); return r; },
    async listSellerLoginCodes(email, sinceIso) { return (state.lc || []).filter((r) => r.email === email && r.created_at >= sinceIso).reverse(); },
    async updateSellerLoginCode(id, patch) { const r = (state.lc || []).find((x) => x.id === id); if (r) Object.assign(r, patch); return r; },
    async upsertApplication2027(row) { state.ap = state.ap || []; const i = state.ap.findIndex((r) => r.email === row.email && r.kind === row.kind); const r = { id: `ap-${state.ap.length + 1}`, created_at: new Date().toISOString(), ...(i >= 0 ? state.ap[i] : {}), ...row }; if (i >= 0) state.ap[i] = r; else state.ap.push(r); return r; },
    async listApplications2027() { return [...(state.ap || [])].reverse(); },
    async createWhaleJuryVote(row) { state.whaleJury = state.whaleJury || []; if (state.whaleJury.some((v) => v.jury_name === row.jury_name)) { const e = new Error('duplicate key 23505'); e.status = 409; e.code = '23505'; throw e; } const r = { id: `00000000-0000-4000-9000-${String(state.whaleJury.length + 1).padStart(12, '0')}`, voided: false, created_at: new Date().toISOString(), ...row }; state.whaleJury.push(r); return r; },
    async listWhaleJuryVotes() { return [...(state.whaleJury || [])]; },
    async listWhaleVotes() { return [...(state.whaleVotes || [])]; },
    async countWhaleVotesByIp(ipHash, sinceIso) { return (state.whaleVotes || []).filter((v) => v.ip_hash === ipHash && v.created_at >= sinceIso).length; },
    async setWhaleVoteVoided(id, voided) { const v = (state.whaleVotes || []).find((x) => x.id === id); if (!v) return null; v.voided = Boolean(voided); return v; },
    async createPartnerBrief(row) { state.briefs = state.briefs || []; const r = { id: String(state.briefs.length + 1), ...row, created_at: new Date().toISOString() }; state.briefs.unshift(r); return r; },
    async listPartnerBriefs() { return state.briefs || []; },
    async createPayoutInfo(row) { state.payoutInfo = state.payoutInfo || new Map(); if (state.payoutInfo.has(row.code)) { const e = new Error('duplicate'); e.status = 409; throw e; } const r = { ...row, created_at: new Date().toISOString() }; state.payoutInfo.set(row.code, r); return r; },
    async createPromoPayout(row) { state.payouts = state.payouts || []; const r = { ...row, created_at: new Date().toISOString() }; state.payouts.unshift(r); return r; },
    async findPromoByEmail(email) { const e = String(email).toLowerCase(); return [...promos.values()].find((c) => (c.email || '').toLowerCase() === e) ?? null; },
    async updatePromoCode(code, patch) { const c = promos.get(code); if (!c) return null; Object.assign(c, patch); return c; },
    async listPromoPaidOrders() { return [...state.orders.values()].filter((o) => o.status === 'paid' && o.promo_code).map((o) => ({ promo_code: o.promo_code, quantity: o.quantity, amount_mxn: o.amount_mxn, pass_id: o.pass_id, paid_at: o.paid_at, buyer_email: o.buyer_email })); },
    async hasPaidOrderByEmail(email) { const e = String(email).toLowerCase(); return [...state.orders.values()].some((o) => o.status === 'paid' && String(o.buyer_email || '').toLowerCase() === e); },
    async createOrder(row) {
      const order = { id: randomUUID(), status: 'pending', created_at: new Date().toISOString(), tickets_emailed_at: null, paid_at: null, provider_reference: null, ...row };
      if (!order.expires_at) order.expires_at = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      state.orders.set(order.id, order);
      return order;
    },
    async getOrder(id) { return state.orders.get(id) ?? null; },
    async updateOrder(id, patch) {
      const order = state.orders.get(id);
      if (!order || order.status !== 'pending') return null;
      Object.assign(order, patch);
      return order;
    },
    async getOrderByTransferReference(reference) { return [...state.orders.values()].find((o) => o.transfer_reference === reference) ?? null; },
    async listTransferOrders() { return [...state.orders.values()].filter((o) => o.payment_method === 'SPEI'); },
    async listAllPasses() { return [...(state.passes?.values?.() ?? state.passes ?? [])]; },
    async listSales({ from, to } = {}) {
      return [...state.orders.values()].filter((o) => (!from || o.created_at >= from) && (!to || o.created_at < to))
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .map((o) => ({ ...o, payment_attempts: state.attempts.filter((a) => a.order_id === o.id), tickets: (state.tickets || []).filter((t) => t.order_id === o.id).map((t) => ({ id: t.id })) }));
    },
    async listInvoiceOrders() { return [...state.orders.values()].filter((o) => o.status === 'paid' && o.metadata?.invoice); },
    async recentAttempts(limit = 25) { return [...state.attempts].reverse().slice(0, limit); },
    async getAttempt(id) { return state.attempts.find((a) => a.id === id) ?? null; },
    async countFailedCardAttempts(sinceIso) { return state.attempts.filter((a) => a.provider === 'tacpay' && a.status === 'failed' && a.created_at >= sinceIso).length; },
    async createAttempt(row) {
      const attempt = { id: randomUUID(), status: 'pending', created_at: new Date(Date.now() + state.attempts.length).toISOString(), ...row };
      state.attempts.push(attempt);
      return attempt;
    },
    async updateAttempt(id, patch) {
      const attempt = state.attempts.find((a) => a.id === id);
      if (attempt) Object.assign(attempt, patch);
      return attempt ?? null;
    },
    async listAttempts(orderId) { return state.attempts.filter((a) => a.order_id === orderId).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); },
    async insertTickets(rows) {
      for (const row of rows) {
        if (!state.tickets.some((t) => t.order_id === row.order_id && t.seq === row.seq)) state.tickets.push({ status: 'valid', ...row });
      }
    },
    async listTickets(orderId) { return state.tickets.filter((t) => t.order_id === orderId).sort((a, b) => a.seq - b.seq); },
    async claimTicketEmail(orderId) {
      const order = state.orders.get(orderId);
      if (!order || order.tickets_emailed_at) return false;
      order.tickets_emailed_at = new Date().toISOString();
      return true;
    },
    async releaseTicketEmail(orderId) { const order = state.orders.get(orderId); if (order) order.tickets_emailed_at = null; },
  };
}
