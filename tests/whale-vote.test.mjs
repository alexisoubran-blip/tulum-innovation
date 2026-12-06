import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../lib/ticketing/memory-store.mjs';
import { whaleVote, WHALE_VOTE_CLOSES_AT } from '../lib/ticketing/whale-vote.mjs';

async function setup({ t = Date.parse('2026-12-01T12:00:00Z') } = {}) {
  const store = createMemoryStore();
  const sent = [];
  const w = whaleVote({ store, now: () => t, sendEmail: async (m) => { sent.push(m); return { sent: true }; }, env: { WHALE_VOTE_SALT: 's' } });
  for (const [i, n] of ['Aeon', 'Hitch', 'Nawaiam', 'Tincadia', 'Cotejo', 'Hablalá', 'Imanku'].entries()) {
    await w.adminWhaleStartupSave({ name: n, sortOrder: i, founder: i === 0 ? 'Ana' : '', website: i === 0 ? 'aeon.io' : '' });
  }
  await w.adminWhaleStartupSave({ name: 'Retired', active: false });
  return { store, w, sent };
}
const five = ['aeon', 'hitch', 'nawaiam', 'tincadia', 'cotejo'];

test('ballot lists only active startups, with founder and https website', async () => {
  const { w } = await setup();
  const b = await w.whaleBallot();
  assert.equal(b.open, true);
  assert.equal(b.picks, 5);
  assert.equal(b.startups.length, 7);
  assert.deepEqual(b.startups[0], { slug: 'aeon', name: 'Aeon', founder: 'Ana', website: 'https://aeon.io', logo: null, onepager: null });
  assert.ok(!b.startups.some((s) => s.slug === 'retired'));
});

test('exactly five picks, valid data, one vote per email and per WhatsApp', async () => {
  const { w, sent } = await setup();
  const base = { name: 'Lu Pérez', email: 'Lu@Mail.com', phone: '+52 984 111 2233', consent: true };
  await assert.rejects(w.castWhaleVote({ ...base, picks: five.slice(0, 3) }), (e) => e.code === 'need_five' && e.extra.missing === 2);
  await assert.rejects(w.castWhaleVote({ ...base, picks: [...five, 'imanku'] }), (e) => e.code === 'need_five');
  await assert.rejects(w.castWhaleVote({ ...base, picks: ['aeon', 'aeon', 'hitch', 'nawaiam', 'tincadia'] }), (e) => e.code === 'need_five' && e.extra.picked === 4);
  await assert.rejects(w.castWhaleVote({ ...base, picks: ['retired', 'hitch', 'nawaiam', 'tincadia', 'cotejo'] }), (e) => e.code === 'need_five');
  await assert.rejects(w.castWhaleVote({ ...base, email: 'x@mailinator.com', picks: five }), (e) => e.code === 'invalid_email');
  await assert.rejects(w.castWhaleVote({ ...base, phone: '123', picks: five }), (e) => e.code === 'invalid_phone');
  const r = await w.castWhaleVote({ ...base, picks: five }, { ip: '1.2.3.4' });
  assert.equal(r.saved, true);
  assert.equal(r.promoCode, 'VOTAWT');
  assert.deepEqual(r.picks, ['Aeon', 'Hitch', 'Nawaiam', 'Tincadia', 'Cotejo']);
  assert.equal(sent[0].to, 'lu@mail.com');
  assert.match(sent[0].text, /VOTAWT/);
  await assert.rejects(w.castWhaleVote({ ...base, phone: '+52 984 999 0000', picks: five }), (e) => e.code === 'already_voted');
  await assert.rejects(w.castWhaleVote({ ...base, email: 'otra@mail.com', picks: five }), (e) => e.code === 'already_voted');
});

test('ranking counts valid votes only, ties share rank; admin can void', async () => {
  const { w } = await setup();
  await w.castWhaleVote({ name: 'Ana', email: 'a@x.com', phone: '5511111111', picks: five });
  await w.castWhaleVote({ name: 'Bea', email: 'b@x.com', phone: '5522222222', picks: ['aeon', 'hitch', 'nawaiam', 'tincadia', 'imanku'] });
  let r = await w.whaleResults();
  assert.equal(r.voters, 2);
  assert.equal(r.ranking[0].votes, 2);
  assert.equal(r.ranking[0].pct, 100);
  assert.deepEqual(r.ranking.slice(0, 4).map((x) => x.rank), [1, 1, 1, 1]);
  assert.equal(r.ranking.find((x) => x.slug === 'cotejo').rank, 5);
  assert.ok(!('email' in r.ranking[0]));
  const admin = await w.adminWhale();
  assert.equal(admin.votes.length, 2);
  await w.adminWhaleVoid({ id: admin.votes[0].id, voided: true });
  r = await w.whaleResults();
  assert.equal(r.voters, 1);
});

test('closed after Friday Dec 11, 21:00 Tulum; honeypot and IP flood protection', async () => {
  const { w: late } = await setup({ t: WHALE_VOTE_CLOSES_AT });
  await assert.rejects(late.castWhaleVote({ name: 'Zoe', email: 'z@x.com', phone: '5512345678', picks: five }), (e) => e.code === 'vote_closed');
  assert.equal((await late.whaleBallot()).open, false);
  assert.equal(new Date(WHALE_VOTE_CLOSES_AT).toISOString(), '2026-12-12T02:00:00.000Z');
  const { w, store } = await setup();
  assert.equal((await w.castWhaleVote({ name: 'Bot', email: 'bot@x.com', phone: '5500000000', picks: five, website_hp: 'spam' })).saved, true);
  assert.equal((await store.listWhaleVotes()).length, 0);
  for (let i = 0; i < 40; i++) await w.castWhaleVote({ name: 'P' + i, email: `p${i}@x.com`, phone: `55100000${String(i).padStart(2, '0')}`, picks: five }, { ip: '9.9.9.9' });
  await assert.rejects(w.castWhaleVote({ name: 'Quique', email: 'q@x.com', phone: '5519999999', picks: five }, { ip: '9.9.9.9' }), (e) => e.code === 'too_many');
});

test('admin can set a one page link per startup (https or /assets pdf)', async () => {
  const { w } = await setup();
  const a = await w.adminWhaleStartupSave({ slug: 'aeon', name: 'Aeon', onepager: 'drive.google.com/file/d/abc/view' });
  assert.equal(a.startup.onepager, 'https://drive.google.com/file/d/abc/view');
  const b = await w.adminWhaleStartupSave({ slug: 'aeon', name: 'Aeon', onepager: '/assets/whale-tank-onepagers/aeon.pdf' });
  assert.equal(b.startup.onepager, '/assets/whale-tank-onepagers/aeon.pdf');
  await assert.rejects(() => w.adminWhaleStartupSave({ slug: 'aeon', name: 'Aeon', onepager: 'javascript:alert(1)' }), /invalid_onepager/);
  const ballot = await w.whaleBallot();
  assert.equal(ballot.startups.find((s) => s.slug === 'aeon').onepager, '/assets/whale-tank-onepagers/aeon.pdf');
});
