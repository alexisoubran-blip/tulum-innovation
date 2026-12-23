// POST /api/tif2027/apply { kind, name, email, phone?, org?, country?, link?, detail?, message?, lang, source }
import { getStore, StoreNotConfiguredError } from '../../lib/ticketing/store.mjs';
import { applications, ApplicationError } from '../../lib/ticketing/applications.mjs';
import { clientIp } from '../../lib/ticketing/whale-runtime.mjs';

export async function POST(request) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  let body = {};
  try { body = await request.json(); } catch {}
  try {
    const r = await applications({ store: await getStore() }).submit(body, { ip: clientIp(request) });
    return new Response(JSON.stringify({ ok: true, ...r }), { status: 200, headers });
  } catch (e) {
    if (e instanceof ApplicationError) return new Response(JSON.stringify({ ok: false, error: e.code }), { status: e.status, headers });
    if (e instanceof StoreNotConfiguredError) return new Response(JSON.stringify({ ok: false, error: 'store_not_configured' }), { status: 503, headers });
    console.error('[apply2027]', e?.name, e?.message);
    return new Response(JSON.stringify({ ok: false, error: 'internal_error' }), { status: 500, headers });
  }
}
