// /admin/whale-resultados — read-only Whale Tank results for the person running the final count:
// public vs investors vs mentors, separately, plus a weights calculator. Key: partner key with scope "whale" (or admin).
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifWhaleResultsKey';
  const tok = { get() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (n) => (Math.round(n * 10) / 10).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const JURY = { investor: ['Alicia Castillo Holley', 'Pamela Jramoy', 'Mati Barbero', 'Ale Bustos', 'Diego Serebrisky', 'Carlos Torres', 'Gregorio Londoño', 'Mario García', 'David Alvo', 'Amaya Baliño', 'Ron Oliver'], mentor: ['Chris Roe', 'Miri Berger', 'Ariana Gómez', 'Alex Santana', 'Abraham (Abe) Ramos', 'Andrés Nájera', 'Paulina de la Garza'] };
  let D = null, rows = [];

  function show(err = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = err; }
  async function load() {
    if (!tok.get()) return show();
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.get() }, body: JSON.stringify({ action: 'whale-results' }) }).catch(() => null);
    if (!r) return show('Sin conexión.');
    if (r.status === 401) { tok.set(''); return show('Clave incorrecta.'); }
    const j = await r.json().catch(() => null);
    if (!j?.ok) { if (j?.error === 'not_allowed' || r.status === 403) { tok.set(''); return show('Esta clave no tiene acceso a resultados.'); } return show('No se pudo cargar.'); }
    D = j; $('login').hidden = true; $('app').hidden = false;
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX', { timeZone: 'America/Cancun' })} · público ${j.open ? 'abierta' : 'cerrada'}`;
    build(); draw();
  }

  // Per-group counts → per-startup metrics.
  function build() {
    const inv = D.jury.votes.filter((v) => v.role === 'investor'), men = D.jury.votes.filter((v) => v.role === 'mentor');
    const cnt = (vs) => { const m = new Map(); for (const v of vs) for (const p of v.picks || []) m.set(p, (m.get(p) || 0) + 1); return m; };
    const ci = cnt(inv), cm = cnt(men);
    rows = D.ranking.map((r) => ({ slug: r.slug, name: r.name, pub: r.votes, inv: ci.get(r.slug) || 0, men: cm.get(r.slug) || 0 }));
    D.n = { pub: D.voters, inv: inv.length, men: men.length };
    D.votedNames = new Set(D.jury.votes.map((v) => v.name));
  }

  function scoreOf(group) {
    const mode = $('mode').value, n = D.n[group], N = rows.length;
    const total = rows.reduce((a, r) => a + r[group], 0);
    if (mode === 'pct') return new Map(rows.map((r) => [r.slug, n ? r[group] / n * 100 : 0]));
    if (mode === 'share') return new Map(rows.map((r) => [r.slug, total ? r[group] / total * 100 : 0]));
    // Borda: rank by votes (ties share the average points), scaled to 0–100.
    const sorted = rows.slice().sort((a, b) => b[group] - a[group]);
    const pts = new Map(); let i = 0;
    while (i < sorted.length) { let j = i; while (j + 1 < sorted.length && sorted[j + 1][group] === sorted[i][group]) j++; const avg = ((N - i) + (N - j)) / 2; for (let k = i; k <= j; k++) pts.set(sorted[k].slug, total ? (avg - 1) / (N - 1) * 100 : 0); i = j + 1; }
    return pts;
  }

  function draw() {
    const wp = +$('wPub').value / 100, wi = +$('wInv').value / 100, top = +$('topN').value;
    $('wPubV').textContent = `${Math.round(wp * 100)}%`; $('wJurV').textContent = `${Math.round((1 - wp) * 100)}%`;
    $('wInvV').textContent = `${Math.round(wi * 100)}%`; $('wMenV').textContent = `${Math.round((1 - wi) * 100)}%`;
    const sp = scoreOf('pub'), si = scoreOf('inv'), sm = scoreOf('men');
    // If one jury group has no votes yet, the jury score uses the other group only.
    const wiEff = D.n.inv && D.n.men ? wi : D.n.inv ? 1 : D.n.men ? 0 : wi;
    const out = rows.map((r) => { const jur = si.get(r.slug) * wiEff + sm.get(r.slug) * (1 - wiEff); return { ...r, p: sp.get(r.slug), i: si.get(r.slug), m: sm.get(r.slug), j: jur, f: sp.get(r.slug) * wp + jur * (1 - wp) }; })
      .sort((a, b) => b.f - a.f || b.pub - a.pub || a.name.localeCompare(b.name));
    const unit = $('mode').value === 'borda' ? 'pts' : '%';
    $('final').innerHTML = out.map((r, k) => `<tr class="${k < top ? 'top' : ''}"><td>${k + 1}</td><td><b>${esc(r.name)}</b></td><td class="num">${f1(r.p)}<span class="sub">${r.pub} votos</span></td><td class="num">${f1(r.i)}<span class="sub">${r.inv} votos</span></td><td class="num">${f1(r.m)}<span class="sub">${r.men} votos</span></td><td class="num">${f1(r.j)}</td><td class="num"><b>${f1(r.f)}</b></td><td style="width:18%"><div class="bar"><i style="width:${Math.round(r.f / Math.max(1, out[0].f) * 100)}%"></i></div></td></tr>`).join('');
    const modeTxt = { pct: 'Cada grupo se mide como el % de sus votantes que eligió a esa startup (0–100), así 600 votos del público y 10 del jurado pesan lo que digan los porcentajes, no los votos crudos.', share: 'Cada grupo se mide como el % del total de votos de ese grupo que recibió la startup.', borda: 'Cada grupo ordena a las startups; la 1.ª recibe 100 puntos y la última 0 (empates comparten puntos).' }[$('mode').value];
    $('how').textContent = `Puntaje final = público × ${Math.round(wp * 100)}% + jurado × ${Math.round((1 - wp) * 100)}%, y jurado = inversionistas × ${Math.round(wiEff * 100)}% + mentores × ${Math.round((1 - wiEff) * 100)}%. ${modeTxt} Unidad: ${unit}.`;
    $('kpis').innerHTML = [['Votantes del público', D.n.pub, 'hl'], ['Inversionistas que votaron', `${D.n.inv} / ${JURY.investor.length}`], ['Mentores que votaron', `${D.n.men} / ${JURY.mentor.length}`], ['Startups', rows.length]].map(([k, v, c]) => `<div class="kpi ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
    const list = (g) => rows.slice().sort((a, b) => b[g] - a[g] || a.name.localeCompare(b.name)).map((r, k) => `<tr class="${k < top && r[g] ? 'top' : ''}"><td>${k + 1}</td><td>${esc(r.name)}</td><td class="num"><b>${r[g]}</b></td><td class="num">${D.n[g] ? f1(r[g] / D.n[g] * 100) + '%' : '—'}</td></tr>`).join('');
    $('pub').innerHTML = list('pub'); $('inv').innerHTML = list('inv'); $('men').innerHTML = list('men');
    $('hPub').textContent = `Público · ${D.n.pub} votantes`; $('hInv').textContent = `Inversionistas · ${D.n.inv} votos`; $('hMen').textContent = `Mentores · ${D.n.men} votos`;
    const nm = new Map(rows.map((r) => [r.slug, r.name]));
    $('jv').innerHTML = D.jury.votes.length ? D.jury.votes.slice().reverse().map((v) => `<tr><td><b>${esc(v.name)}</b></td><td>${v.role === 'investor' ? 'Inversionista' : 'Mentor'}</td><td>${(v.picks || []).map((p) => esc(nm.get(p) || p)).join(', ')}</td><td>${new Date(v.createdAt).toLocaleString('es-MX', { timeZone: 'America/Cancun', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</td></tr>`).join('') : '<tr><td colspan="4" class="sub">Todavía no vota nadie del jurado.</td></tr>';
    const miss = [...JURY.investor, ...JURY.mentor].filter((n) => !D.votedNames.has(n));
    $('missing').textContent = miss.length ? `Faltan por votar: ${miss.join(', ')}.` : 'Ya votó todo el jurado.';
    D.out = out;
  }

  function csv() {
    const c = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Lugar', 'Startup', 'Votos público', '% público', 'Votos inversionistas', '% inversionistas', 'Votos mentores', '% mentores', 'Puntaje jurado', 'Puntaje final'].map(c).join(',')];
    D.out.forEach((r, k) => lines.push([k + 1, r.name, r.pub, f1(r.p), r.inv, f1(r.i), r.men, f1(r.m), f1(r.j), f1(r.f)].map(c).join(',')));
    lines.push(''); lines.push(['Jurado', 'Rol', 'Votó por', 'Fecha'].map(c).join(','));
    const nm = new Map(rows.map((r) => [r.slug, r.name]));
    D.jury.votes.forEach((v) => lines.push([v.name, v.role === 'investor' ? 'Inversionista' : 'Mentor', (v.picks || []).map((p) => nm.get(p) || p).join(' | '), v.createdAt].map(c).join(',')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `whale-tank-resultados-${new Date().toISOString().slice(0, 16).replace(':', '')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  ['wPub', 'wInv'].forEach((id) => $(id).addEventListener('input', () => D && draw()));
  ['mode', 'topN'].forEach((id) => $(id).addEventListener('change', () => D && draw()));
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); tok.set($('key').value.trim()); $('key').value = ''; load(); });
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => { tok.set(''); show(); });
  $('csv').addEventListener('click', () => D && csv());
  setInterval(() => { if (D && !document.hidden) load(); }, 60000);
  load();
})();
