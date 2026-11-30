// Wiring for the Whale Tank vote functions (store + email), with JSON errors that never leak details.
import { getStore, StoreNotConfiguredError } from './store.mjs';
import { sendTicketEmail } from './email.mjs';
import { whaleVote, WhaleVoteError } from './whale-vote.mjs';

export async function getWhaleVote() {
  return whaleVote({ store: await getStore(), sendEmail: sendTicketEmail });
}

export function clientIp(request) {
  const fwd = request.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || request.headers.get('x-real-ip') || null;
}

export async function whaleHandle(fn, { cache = 'no-store' } = {}) {
  const headers = { 'content-type': 'application/json', 'cache-control': cache, 'x-robots-tag': 'noindex' };
  try {
    return new Response(JSON.stringify({ ok: true, ...(await fn(await getWhaleVote())) }), { status: 200, headers });
  } catch (error) {
    headers['cache-control'] = 'no-store';
    if (error instanceof WhaleVoteError) return new Response(JSON.stringify({ ok: false, error: error.code, ...error.extra }), { status: error.status, headers });
    if (error instanceof StoreNotConfiguredError) return new Response(JSON.stringify({ ok: false, error: 'store_not_configured' }), { status: 503, headers });
    console.error('[whale-vote]', error?.name, error?.message);
    return new Response(JSON.stringify({ ok: false, error: 'internal_error' }), { status: 500, headers });
  }
}
