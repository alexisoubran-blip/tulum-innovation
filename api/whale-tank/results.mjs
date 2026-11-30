// GET /api/whale-tank/results → public live ranking (names, votes, %), cached a few seconds at the edge
// so the screens at the venue and many phones refreshing do not hit the database every time.
import { whaleHandle } from '../../lib/ticketing/whale-runtime.mjs';

export async function GET() {
  return whaleHandle((w) => w.whaleResults(), { cache: 'public, max-age=0, s-maxage=5, stale-while-revalidate=20' });
}
