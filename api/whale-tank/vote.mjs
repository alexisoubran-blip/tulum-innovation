// GET  /api/whale-tank/vote → ballot: open?, closing time and the active startups.
// POST /api/whale-tank/vote { name, email, phone, picks: [5 slugs], consent, lang } → one ballot per email and per WhatsApp.
import { whaleHandle, clientIp } from '../../lib/ticketing/whale-runtime.mjs';

export async function GET() {
  return whaleHandle((w) => w.whaleBallot(), { cache: 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' });
}

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  return whaleHandle((w) => w.castWhaleVote(body, { ip: clientIp(request) }));
}
