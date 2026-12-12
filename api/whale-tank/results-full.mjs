// GET /api/whale-tank/results-full → the same read-only view as the /admin/whale-resultados page, open without a key
// (requested Dec 11, 2026). Public, jury and weights only: no voter emails, phones or the public voter list.
import { whaleHandle } from '../../lib/ticketing/whale-runtime.mjs';

export async function GET() {
  return whaleHandle(async (w) => {
    const d = await w.adminWhale();
    const { votes, startups, ...rest } = d;
    return { role: 'public', ...rest, jury: { ...d.jury, votes: d.jury.votes.map(({ email, phone, ...v }) => v) } };
  }, { cache: 'public, max-age=0, s-maxage=5, stale-while-revalidate=20' });
}
