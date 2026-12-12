// /admin/votos — Whale Tank audience vote: ranking, ballot startups (editable) and voter database. Admin token only.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifAdminToken';
  const tok = { get() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ERR = { invalid_name: 'Falta el nombre.', invalid_slug: 'Nombre no válido para la liga.', invalid_website: 'La web debe ser una liga https://…', invalid_logo: 'El logo debe ser una ruta /assets/…', invalid_onepager: 'El one page debe ser una liga https://… o /assets/….pdf', vote_not_found: 'No encontré ese voto.' };
  let data = null;

  async function api(body) {
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.get() }, body: JSON.stringify(body) });
    if (r.status === 401) { tok.set(''); show('Clave incorrecta.'); throw new Error('401'); }
    return r.json();
  }
  function show(err = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = err; }

  async function load() {
    const j = await api({ action: 'whale' }).catch(() => null);
    if (!j) return;
    if (!j.ok) { show(j.error === 'read_only' ? 'Tu clave es de solo lectura.' : 'No se pudo cargar.'); return; }
    data = j; $('login').hidden = true; $('app').hidden = false;
    const close = new Date(j.closesAt);
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX')} · ${j.open ? 'abierta, cierra' : 'cerrada desde'} ${close.toLocaleString('es-MX', { timeZone: 'America/Cancun', dateStyle: 'full', timeStyle: 'short' })} (Tulum)`;
    const consent = j.votes.filter((v) => v.consent && !v.voided).length;
    $('kpis').innerHTML = [['Votantes', j.voters, 'hl'], ['Votos emitidos', j.voters * 5], ['Aceptan noticias', consent], ['Anulados', j.voided], ['Startups en boleta', j.startups.filter((s) => s.active).length]]
      .map(([k, v, c]) => `<div class="kpi ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
    const max = Math.max(1, ...j.ranking.map((r) => r.votes));
    $('rank').innerHTML = j.ranking.map((r) => `<tr class="${r.rank <= 5 && r.votes ? 'top' : ''}"><td>${r.rank}</td><td><b>${esc(r.name)}</b>${r.founder ? `<span class="sub">${esc(r.founder)}</span>` : ''}</td><td style="width:40%"><div class="bar"><i style="width:${Math.round(r.votes / max * 100)}%"></i></div></td><td class="num"><b>${r.votes}</b></td><td class="num">${r.pct}%</td></tr>`).join('');
    const jr = j.jury || { voters: 0, of: 0, ranking: [], votes: [] };
    const nm = new Map(j.startups.map((s) => [s.slug, s.name]));
    $('juryOf').textContent = `· ${jr.voters} de ${jr.of} han votado`;
    $('juryRank').innerHTML = jr.ranking.map((r, i) => `<tr class="${i < 5 && r.votes ? 'top' : ''}"><td>${i + 1}</td><td><b>${esc(r.name)}</b></td><td class="num"><b>${r.votes}</b></td></tr>`).join('');
    $('juryVotes').innerHTML = jr.votes.length ? jr.votes.slice().reverse().map((v) => `<tr><td>${new Date(v.createdAt).toLocaleString('es-MX', { timeZone: 'America/Cancun' })}</td><td><b>${esc(v.name)}</b></td><td>${v.role === 'investor' ? 'Inversionista' : 'Mentor'}</td><td>${esc(v.email)}</td><td>${esc(v.phone)}</td><td>${(v.picks || []).map((p) => esc(nm.get(p) || p)).join(', ')}</td></tr>`).join('') : '<tr><td colspan="6" class="sub">Todavía no vota nadie del jurado.</td></tr>';
    drawStartups(); drawVotes();
  }

  function drawStartups() {
    const row = (s, isNew) => `<tr data-slug="${esc(s.slug || '')}">
      <td style="width:88px"><input class="field" name="sortOrder" type="number" value="${esc(s.sortOrder ?? '')}"></td>
      <td>${s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="">` : '<span class="sub">—</span>'}</td>
      <td><input class="field" name="name" value="${esc(s.name || '')}" placeholder="${isNew ? 'Nueva startup' : ''}"></td>
      <td><input class="field" name="founder" value="${esc(s.founder || '')}" placeholder="Nombre del fundador"></td>
      <td><input class="field" name="website" value="${esc(s.website || '')}" placeholder="https://…"></td>
      <td><input class="field" name="onepager" value="${esc(s.onepager || '')}" placeholder="One page https://…"></td>
      <td><input class="field" name="logo" value="${esc(s.logo || '')}" placeholder="/assets/…"></td>
      <td><select class="field" name="active"><option value="1" ${s.active !== false ? 'selected' : ''}>Sí</option><option value="0" ${s.active === false ? 'selected' : ''}>No</option></select></td>
      <td><button class="btn mini gold" data-save type="button">${isNew ? 'Agregar' : 'Guardar'}</button></td></tr>`;
    $('startups').innerHTML = data.startups.map((s) => row(s, false)).join('') + row({ sortOrder: (data.startups.length + 1) * 10, active: true }, true);
  }

  function drawVotes() {
    const q = $('q').value.trim().toLowerCase();
    const names = new Map(data.startups.map((s) => [s.slug, s.name]));
    const list = data.votes.filter((v) => !q || `${v.name} ${v.email} ${v.phone}`.toLowerCase().includes(q));
    $('votes').innerHTML = list.slice(0, 500).map((v) => `<tr class="${v.voided ? 'off' : ''}">
      <td style="white-space:nowrap">${new Date(v.createdAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td>
      <td>${esc(v.name)}</td><td>${esc(v.email)}</td><td><a href="https://wa.me/${esc(v.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener" style="color:var(--ok)">${esc(v.phone)}</a></td>
      <td><span class="sub" style="color:var(--paper)">${v.picks.map((p) => esc(names.get(p) || p)).join(' · ')}</span></td>
      <td>${v.consent ? '<span class="pill ok">Sí</span>' : '<span class="pill no">No</span>'}</td>
      <td>${v.voided ? '<span class="pill bad">Anulado</span>' : '<span class="pill ok">Cuenta</span>'}</td>
      <td><button class="btn mini" type="button" data-void="${esc(v.id)}" data-on="${v.voided ? '0' : '1'}">${v.voided ? 'Restaurar' : 'Anular'}</button></td></tr>`).join('')
      || '<tr><td colspan="8" class="sub" style="padding:18px">Todavía no hay votos.</td></tr>';
  }

  $('startups').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-save]'); if (!b) return;
    const tr = b.closest('tr'); const f = (n) => tr.querySelector(`[name=${n}]`).value;
    b.disabled = true; $('stMsg').className = 'msg'; $('stMsg').textContent = 'Guardando…';
    const j = await api({ action: 'whale-startup-save', slug: tr.dataset.slug || undefined, name: f('name'), founder: f('founder'), website: f('website'), onepager: f('onepager'), logo: f('logo'), sortOrder: f('sortOrder'), active: f('active') === '1' }).catch(() => null);
    b.disabled = false;
    if (!j?.ok) { $('stMsg').className = 'msg bad'; $('stMsg').textContent = ERR[j?.error] || 'No se pudo guardar.'; return; }
    $('stMsg').textContent = `Guardado: ${j.startup.name}`; load();
  });
  $('votes').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-void]'); if (!b) return;
    b.disabled = true;
    const j = await api({ action: 'whale-void', id: b.dataset.void, voided: b.dataset.on === '1' }).catch(() => null);
    b.disabled = false; if (j?.ok) load();
  });
  $('csv').addEventListener('click', () => {
    const names = new Map(data.startups.map((s) => [s.slug, s.name]));
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['fecha', 'nombre', 'correo', 'whatsapp', 'acepta_noticias', 'estado', 'idioma', 'voto_1', 'voto_2', 'voto_3', 'voto_4', 'voto_5'],
      ...data.votes.map((v) => [new Date(v.createdAt).toISOString(), v.name, v.email, v.phone, v.consent ? 'si' : 'no', v.voided ? 'anulado' : 'cuenta', v.lang || '', ...v.picks.map((p) => names.get(p) || p)])];
    const blob = new Blob(['﻿' + rows.map((r) => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `whale-tank-votantes-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('q').addEventListener('input', () => data && drawVotes());
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); tok.set($('key').value.trim()); load(); });
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => { tok.set(''); show(); });
  tok.get() ? load() : show();
})();
