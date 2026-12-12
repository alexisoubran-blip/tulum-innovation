// Whale Tank public vote (/vota): each person (one per email and one per WhatsApp) picks exactly 5
// startups for the grand final. The public ranking is half of the decision; mentors and investors
// score the other half offline. Voting closes Friday Dec 11, 2026, 21:00 in Tulum (UTC-5).
import { createHash } from 'node:crypto';

export const WHALE_VOTE_CLOSES_AT = Date.parse('2026-12-12T02:00:00Z'); // Fri Dec 11, 21:00 Tulum
export const WHALE_VOTE_PICKS = 5;
export const WHALE_VOTE_PROMO = 'VOTAWT';
// Mentors & investors (private link). Names must match this list exactly; one vote per name.
export const WHALE_JURY_CLOSES_AT = Date.parse('2026-12-13T05:59:00Z'); // Sat Dec 12, 23:59 Tulum
export const WHALE_JURY = [
  ...['Alicia Castillo Holley', 'Pamela Jramoy', 'Mati Barbero', 'Ale Bustos', 'Diego Serebrisky', 'Carlos Torres', 'Gregorio Londoño', 'Mario García', 'David Alvo', 'Amaya Baliño', 'Ron Oliver'].map((name) => ({ name, role: 'investor' })),
  ...['Chris Roe', 'Miri Berger', 'Ariana Gómez', 'Alex Santana', 'Abraham (Abe) Ramos', 'Andrés Nájera', 'Paulina de la Garza'].map((name) => ({ name, role: 'mentor' })),
];
const IP_LIMIT_PER_HOUR = 40; // shared venue wifi: generous, but stops scripted floods

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const DISPOSABLE = new Set(['mailinator.com', 'yopmail.com', 'guerrillamail.com', 'sharklasers.com', 'tempmail.com', 'temp-mail.org', '10minutemail.com', 'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'fakeinbox.com']);

export class WhaleVoteError extends Error {
  constructor(code, status = 400, extra = {}) { super(code); this.code = code; this.status = status; this.extra = extra; }
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const publicStartup = (s) => ({ slug: s.slug, name: s.name, founder: s.founder || null, website: s.website || null, logo: s.logo || null, onepager: s.onepager || null });

export function whaleVote({ store, env = process.env, now = () => Date.now(), sendEmail = null, siteUrl = 'https://www.tuluminnovationfest.com', closesAt = WHALE_VOTE_CLOSES_AT, juryClosesAt = WHALE_JURY_CLOSES_AT }) {
  const isOpen = () => now() < closesAt;
  const salt = env.WHALE_VOTE_SALT || env.ORDER_TOKEN_SECRET || 'tif-whale-vote';
  const ipHash = (ip) => (ip ? createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32) : null);
  const activeStartups = async () => (await store.listWhaleStartups()).filter((s) => s.active);

  async function tally() {
    const [startups, votes] = await Promise.all([store.listWhaleStartups(), store.listWhaleVotes()]);
    const valid = votes.filter((v) => !v.voided);
    const count = new Map(startups.map((s) => [s.slug, 0]));
    for (const v of valid) for (const p of v.picks || []) if (count.has(p)) count.set(p, count.get(p) + 1);
    const ranking = startups.filter((s) => s.active)
      .map((s) => ({ ...publicStartup(s), votes: count.get(s.slug) || 0, pct: valid.length ? Math.round((count.get(s.slug) || 0) / valid.length * 1000) / 10 : 0 }))
      .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name))
      .map((s, i, arr) => ({ ...s, rank: i && arr[i - 1].votes === s.votes ? null : i + 1 }));
    // Ties share the rank of the first startup with that many votes.
    let last = 1; for (const r of ranking) { if (r.rank) last = r.rank; else r.rank = last; }
    return { startups, votes, valid, ranking };
  }

  return {
    async whaleBallot() {
      return { open: isOpen(), closesAt: new Date(closesAt).toISOString(), picks: WHALE_VOTE_PICKS, startups: (await activeStartups()).map(publicStartup) };
    },

    async castWhaleVote(body = {}, { ip = null } = {}) {
      if (!isOpen()) throw new WhaleVoteError('vote_closed', 403);
      if (clean(body.website_hp, 50)) return { saved: true, picks: [], promoCode: WHALE_VOTE_PROMO }; // honeypot: bots get a silent success
      const name = clean(body.name, 80);
      if (name.length < 2) throw new WhaleVoteError('invalid_name');
      const email = clean(body.email, 120).toLowerCase();
      if (!EMAIL_RE.test(email) || DISPOSABLE.has(email.split('@')[1])) throw new WhaleVoteError('invalid_email');
      const digits = String(body.phone ?? '').replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 16) throw new WhaleVoteError('invalid_phone');
      const phone = `+${digits}`;
      const active = await activeStartups();
      const valid = new Set(active.map((s) => s.slug));
      const picks = [...new Set((Array.isArray(body.picks) ? body.picks : []).map((p) => String(p)))].filter((p) => valid.has(p));
      if (picks.length !== WHALE_VOTE_PICKS) throw new WhaleVoteError('need_five', 400, { picked: picks.length, missing: WHALE_VOTE_PICKS - picks.length });
      const ih = ipHash(ip);
      if (ih && (await store.countWhaleVotesByIp(ih, new Date(now() - 3600e3).toISOString())) >= IP_LIMIT_PER_HOUR) throw new WhaleVoteError('too_many', 429);
      try {
        await store.createWhaleVote({ name, email, phone, picks, consent: body.consent === true, lang: body.lang === 'en' ? 'en' : 'es', ip_hash: ih, created_at: new Date(now()).toISOString() });
      } catch (e) {
        if (e?.status === 409 || e?.code === '23505' || /duplicate|23505/.test(String(e?.message))) throw new WhaleVoteError('already_voted', 409);
        throw e;
      }
      const chosen = picks.map((p) => active.find((s) => s.slug === p)?.name).filter(Boolean);
      if (sendEmail) {
        const es = body.lang !== 'en';
        const list = chosen.map((n) => `• ${n}`).join('\n');
        const htmlList = chosen.map((n) => `<li>${n.replace(/[<>&]/g, '')}</li>`).join('');
        try {
          await sendEmail({
            to: email, name,
            subject: es ? 'Tu voto en Whale Tank quedó registrado 🐋' : 'Your Whale Tank vote is in 🐋',
            text: es ? `¡Gracias, ${name}! Votaste por:\n${list}\n\nLa votación cierra el viernes 11 de diciembre a las 21:00 (Tulum). Sigue el ranking en ${siteUrl}/vota\n\nTu regalo: 10% de descuento en tu pase con el código ${WHALE_VOTE_PROMO}: ${siteUrl}/tickets?code=${WHALE_VOTE_PROMO}`
              : `Thank you, ${name}! You voted for:\n${list}\n\nVoting closes Friday, December 11 at 9 pm (Tulum). Follow the ranking at ${siteUrl}/vota\n\nYour gift: 10% off your pass with code ${WHALE_VOTE_PROMO}: ${siteUrl}/tickets?code=${WHALE_VOTE_PROMO}`,
            html: es ? `<p>¡Gracias, ${name.replace(/[<>&]/g, '')}! Votaste por:</p><ul>${htmlList}</ul><p>La votación cierra el <b>viernes 11 de diciembre a las 21:00</b> (Tulum). Sigue el ranking en <a href="${siteUrl}/vota">${siteUrl}/vota</a>.</p><p><b>Tu regalo:</b> 10% de descuento en tu pase con el código <b>${WHALE_VOTE_PROMO}</b>: <a href="${siteUrl}/tickets?code=${WHALE_VOTE_PROMO}">compra aquí</a>.</p>`
              : `<p>Thank you, ${name.replace(/[<>&]/g, '')}! You voted for:</p><ul>${htmlList}</ul><p>Voting closes <b>Friday, December 11 at 9 pm</b> (Tulum). Follow the ranking at <a href="${siteUrl}/vota">${siteUrl}/vota</a>.</p><p><b>Your gift:</b> 10% off your pass with code <b>${WHALE_VOTE_PROMO}</b>: <a href="${siteUrl}/tickets?code=${WHALE_VOTE_PROMO}">get it here</a>.</p>`,
          }, { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL });
        } catch { /* the vote is saved; the email is a courtesy */ }
      }
      return { saved: true, picks: chosen, promoCode: WHALE_VOTE_PROMO };
    },

    // Jury ballot: the fixed list of names (minus those who already voted) and the startups.
    async juryBallot() {
      const done = new Set((await store.listWhaleJuryVotes()).filter((v) => !v.voided).map((v) => v.jury_name));
      return { open: now() < juryClosesAt, closesAt: new Date(juryClosesAt).toISOString(), picks: WHALE_VOTE_PICKS,
        jury: WHALE_JURY.map((j) => ({ ...j, voted: done.has(j.name) })), startups: (await activeStartups()).map(publicStartup) };
    },

    async castJuryVote(body = {}, { ip = null } = {}) {
      if (now() >= juryClosesAt) throw new WhaleVoteError('vote_closed', 403);
      if (clean(body.website_hp, 50)) return { saved: true, picks: [] };
      const member = WHALE_JURY.find((j) => j.name === clean(body.name, 80));
      if (!member) throw new WhaleVoteError('not_on_list');
      const email = clean(body.email, 120).toLowerCase();
      if (!EMAIL_RE.test(email)) throw new WhaleVoteError('invalid_email');
      const digits = String(body.phone ?? '').replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 16) throw new WhaleVoteError('invalid_phone');
      const active = await activeStartups();
      const valid = new Set(active.map((x) => x.slug));
      const picks = [...new Set((Array.isArray(body.picks) ? body.picks : []).map(String))].filter((p) => valid.has(p));
      if (picks.length !== WHALE_VOTE_PICKS) throw new WhaleVoteError('need_five', 400, { picked: picks.length, missing: WHALE_VOTE_PICKS - picks.length });
      try {
        await store.createWhaleJuryVote({ jury_name: member.name, role: member.role, email, phone: `+${digits}`, picks, lang: body.lang === 'en' ? 'en' : 'es', ip_hash: ipHash(ip), created_at: new Date(now()).toISOString() });
      } catch (e) {
        if (e?.status === 409 || e?.code === '23505' || /duplicate|23505/.test(String(e?.message))) throw new WhaleVoteError('already_voted', 409);
        throw e;
      }
      return { saved: true, picks: picks.map((p) => active.find((x) => x.slug === p)?.name).filter(Boolean) };
    },

    // Public ranking for /vota and the screens at the venue: names, votes and percentages only.
    async whaleResults() {
      const { valid, ranking } = await tally();
      return { open: isOpen(), closesAt: new Date(closesAt).toISOString(), voters: valid.length, ranking, updatedAt: new Date(now()).toISOString() };
    },

    // Admin: everything, including the voter database (consent flag included).
    async adminWhale() {
      const { startups, votes, valid, ranking } = await tally();
      return {
        open: isOpen(), closesAt: new Date(closesAt).toISOString(), voters: valid.length, voided: votes.length - valid.length, ranking,
        startups: startups.map((s) => ({ ...publicStartup(s), sortOrder: s.sort_order, active: s.active })),
        jury: await (async () => {
          const jv = (await store.listWhaleJuryVotes?.() || []).filter((v) => !v.voided);
          const c = new Map(); for (const v of jv) for (const p of v.picks || []) c.set(p, (c.get(p) || 0) + 1);
          return { voters: jv.length, of: WHALE_JURY.length,
            ranking: startups.filter((x) => x.active).map((x) => ({ slug: x.slug, name: x.name, votes: c.get(x.slug) || 0 })).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name)),
            votes: jv.map((v) => ({ name: v.jury_name, role: v.role, email: v.email, phone: v.phone, picks: v.picks, createdAt: v.created_at })) };
        })(),
        votes: votes.slice().reverse().map((v) => ({ id: v.id, name: v.name, email: v.email, phone: v.phone, picks: v.picks, consent: v.consent, lang: v.lang, voided: v.voided, createdAt: v.created_at })),
      };
    },

    async adminWhaleStartupSave(body = {}) {
      const name = clean(body.name, 80);
      if (!name) throw new WhaleVoteError('invalid_name');
      const slug = clean(body.slug, 60).toLowerCase() || name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      if (!/^[a-z0-9-]{2,60}$/.test(slug)) throw new WhaleVoteError('invalid_slug');
      let website = clean(body.website, 200);
      if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
      website = website.replace(/^http:\/\//i, 'https://');
      if (website && !/^https:\/\/[^\s]{3,200}$/.test(website)) throw new WhaleVoteError('invalid_website');
      const logo = clean(body.logo, 200);
      if (logo && !/^\/assets\/[a-z0-9/_.-]+$/.test(logo)) throw new WhaleVoteError('invalid_logo');
      let onepager = clean(body.onepager, 300);
      if (onepager && !onepager.startsWith('/')) {
        if (/^[a-z][a-z0-9+.-]*:(?!\/\/)/i.test(onepager)) throw new WhaleVoteError('invalid_onepager');
        if (!/^https?:\/\//i.test(onepager)) onepager = `https://${onepager}`;
        onepager = onepager.replace(/^http:\/\//i, 'https://');
      }
      if (onepager && !/^(https:\/\/[^\s]{3,300}|\/assets\/[a-z0-9/_.-]+\.(pdf|webp|png|jpg))$/i.test(onepager)) throw new WhaleVoteError('invalid_onepager');
      const row = { slug, name, founder: clean(body.founder, 120) || null, website: website || null, logo: logo || null, active: body.active !== false };
      if (body.onepager !== undefined) row.onepager = onepager || null;
      if (Number.isFinite(Number(body.sortOrder))) row.sort_order = Math.round(Number(body.sortOrder));
      const saved = await store.upsertWhaleStartup(row);
      return { startup: { ...publicStartup(saved), sortOrder: saved.sort_order, active: saved.active } };
    },

    async adminWhaleVoid({ id, voided } = {}) {
      const v = await store.setWhaleVoteVoided(id, voided !== false);
      if (!v) throw new WhaleVoteError('vote_not_found', 404);
      return { id: v.id, voided: v.voided };
    },
  };
}
