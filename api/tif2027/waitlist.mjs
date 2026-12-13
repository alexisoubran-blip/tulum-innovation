// POST /api/tif2027/waitlist { kind: guest|sponsor, name, email, phone?, company?, note?, attended?, lang, source }
import { getStore, StoreNotConfiguredError } from '../../lib/ticketing/store.mjs';
import { waitlist, WaitlistError } from '../../lib/ticketing/waitlist.mjs';
import { clientIp } from '../../lib/ticketing/whale-runtime.mjs';

export async function POST(request) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  let body = {};
  try { body = await request.json(); } catch {}
  try {
    const r = await waitlist({ store: await getStore() }).join(body, { ip: clientIp(request) });
    return new Response(JSON.stringify({ ok: true, ...r }), { status: 200, headers });
  } catch (e) {
    if (e instanceof WaitlistError) return new Response(JSON.stringify({ ok: false, error: e.code }), { status: e.status, headers });
    if (e instanceof StoreNotConfiguredError) return new Response(JSON.stringify({ ok: false, error: 'store_not_configured' }), { status: 503, headers });
    console.error('[waitlist]', e?.name, e?.message);
    return new Response(JSON.stringify({ ok: false, error: 'internal_error' }), { status: 500, headers });
  }
}
