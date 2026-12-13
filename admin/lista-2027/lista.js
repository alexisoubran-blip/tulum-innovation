// /admin/lista-2027 — TIF 2027 interest list (guests & sponsors). Admin token only.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifAdminToken';
  const tok = { get() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let D = null;
  function show(e = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = e; }
  async function load() {
    if (!tok.get()) return show();
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.get() }, body: JSON.stringify({ action: 'waitlist-2027' }) }).catch(() => null);
    if (!r) return show('Sin conexión.');
    if (r.status === 401) { tok.set(''); return show('Clave incorrecta.'); }
    const j = await r.json().catch(() => null);
    if (!j?.ok) return show('No se pudo cargar (¿clave de admin?).');
    D = j; $('login').hidden = true; $('app').hidden = false;
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX', { timeZone: 'America/Cancun' })}`;
    $('kpis').innerHTML = [['Total', j.total, 'hl'], ['Invitados', j.guests], ['Sponsors', j.sponsors]].map(([k, v, c]) => `<div class="kpi ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
    $('rows').innerHTML = j.rows.length ? j.rows.map((x) => `<tr><td>${new Date(x.created_at).toLocaleString('es-MX', { timeZone: 'America/Cancun', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${x.kind === 'sponsor' ? '<span class="pill ok">Sponsor</span>' : '<span class="pill no">Invitado</span>'}</td><td><b>${esc(x.name)}</b></td><td>${esc(x.email)}</td><td>${esc(x.phone || '')}</td><td>${esc(x.company || '')}</td><td>${x.attended == null ? '' : x.attended ? 'Sí' : 'No'}</td><td>${esc(x.note || '')}</td></tr>`).join('') : '<tr><td colspan="8" class="sub">Todavía no hay registros.</td></tr>';
  }
  $('csv').addEventListener('click', () => {
    if (!D) return; const c = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const L = [['Fecha', 'Tipo', 'Nombre', 'Correo', 'WhatsApp', 'Empresa', 'Vino 2026', 'Nota', 'Idioma', 'Origen'].map(c).join(',')].concat(D.rows.map((x) => [x.created_at, x.kind, x.name, x.email, x.phone, x.company, x.attended, x.note, x.lang, x.source].map(c).join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + L.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'tif2027-lista.csv'; a.click();
  });
  $('refresh').addEventListener('click', load);
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); tok.set($('key').value.trim()); $('key').value = ''; load(); });
  load();
})();
