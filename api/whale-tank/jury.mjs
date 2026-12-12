// GET  /api/whale-tank/jury → jury ballot (names list + startups). Private link: /vota/jurado-k7m2q9
// POST /api/whale-tank/jury { name (from the list), email, phone, picks: [5 slugs], lang } → one vote per jury member.
import { whaleHandle, clientIp } from '../../lib/ticketing/whale-runtime.mjs';

export async function GET() {
  return whaleHandle((w) => w.juryBallot());
}

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  return whaleHandle((w) => w.castJuryVote(body, { ip: clientIp(request) }));
}
