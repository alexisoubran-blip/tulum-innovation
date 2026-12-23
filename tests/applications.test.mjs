import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../lib/ticketing/memory-store.mjs';
import { applications } from '../lib/ticketing/applications.mjs';

test('TIF 2027 open calls: validates, upserts per category and lists by kind', async () => {
  const store = createMemoryStore({ passes: [], rate: 18 });
  const a = applications({ store });
  await assert.rejects(a.submit({ kind: 'nope', name: 'Ana', email: 'a@b.co' }), { code: 'invalid_kind' });
  await assert.rejects(a.submit({ kind: 'sponsor', name: 'Ana', email: 'a@b.co' }), { code: 'invalid_org' });
  await assert.rejects(a.submit({ kind: 'speaker', name: 'Ana', email: 'bad' }), { code: 'invalid_email' });
  await a.submit({ kind: 'speaker', name: 'Ana López', email: 'ANA@x.com', link: 'linkedin.com/in/ana', detail: 'IA', lang: 'en' });
  await a.submit({ kind: 'speaker', name: 'Ana López', email: 'ana@x.com', detail: 'IA y capital' });
  await a.submit({ kind: 'volunteer', name: 'Ana López', email: 'ana@x.com' });
  assert.deepEqual(await a.submit({ kind: 'speaker', name: 'Bot', email: 'b@x.com', website_hp: 'x' }), { saved: true });
  const l = await a.list();
  assert.equal(l.total, 2);
  assert.equal(l.byKind.speaker, 1);
  assert.equal(l.rows.find((r) => r.kind === 'speaker').detail, 'IA y capital');
  assert.equal(l.rows.find((r) => r.kind === 'speaker').link, 'https://linkedin.com/in/ana');
});
