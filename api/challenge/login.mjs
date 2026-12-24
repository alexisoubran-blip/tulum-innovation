// POST /api/challenge/login — seller dashboard login (/vendedor).
//   { step: "request", email, lang }  → emails a 6-digit code (15 min)
//   { step: "verify", email, code }   → { token } for /api/challenge/my-code and payout-info (30 days)
//   { step: "code", email, sellerCode } → view-only { token } with the seller's own code (no bank details)
import { handle, readJson } from '../../lib/ticketing/runtime.mjs';

export async function POST(request) {
  const body = await readJson(request);
  return handle((checkout) => body.step === 'verify' ? checkout.sellerLoginVerify(body) : body.step === 'code' ? checkout.sellerLoginByCode(body) : checkout.sellerLoginRequest(body));
}
