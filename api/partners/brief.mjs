// POST /api/partners/brief — a guest of a private partner page sends their tailored brief.
import { handle, readJson } from '../../lib/ticketing/runtime.mjs';

export async function POST(request) {
  const body = await readJson(request);
  return handle((checkout) => checkout.savePartnerBrief({ slug: body?.slug, answers: body?.answers }));
}
