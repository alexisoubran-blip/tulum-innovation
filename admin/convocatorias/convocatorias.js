// /admin/convocatorias — TIF 2027 open-call applications. Admin token only.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifAdminToken';
  const NAMES = { speaker: 'Speakers', sponsor: 'Patrocinadores', partner: 'Partners', media: 'Medios', ambassador: 'Embajadores', volunteer: 'Voluntarios', music: 'DJs y músicos', wellness: 'Wellness', 'whale-tank': 'Whale Tank', 'mentor-investor': 'Mentores e inversionistas' };
  const tok = { get() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u || '') ? u : '';
  let D = null;
  $('flt').innerHTML += Object.entries(NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  function show(e = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = e; }
  const rows = () => (D?.rows || []).filter((x) => !$('flt').value || x.kind === $('flt').value);
  function render() {
    const R = rows();
    $('rows').innerHTML = R.length ? R.map((x) => `<tr><td>${new Date(x.updated_at || x.created_at).toLocaleString('es-MX', { timeZone: 'America/Cancun', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td><span class="pill ok">${esc(NAMES[x.kind] || x.kind)}</span></td><td><b>${esc(x.name)}</b></td><td>${esc(x.email)}</td><td>${esc(x.phone || '')}</td><td>${esc(x.org || '')}</td><td>${esc(x.country || '')}</td><td>${safeUrl(x.link) ? `<a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer" style="color:var(--gold)">abrir</a>` : ''}</td><td>${esc(x.detail || '')}</td><td style="max-width:320px">${esc(x.message || '')}</td></tr>`).join('') : '<tr><td colspan="10" class="sub">Todavía no hay postulaciones.</td></tr>';
  }
  async function load() {
    if (!tok.get()) return show();
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.get() }, body: JSON.stringify({ action: 'applications-2027' }) }).catch(() => null);
    if (!r) return show('Sin conexión.');
    if (r.status === 401) { tok.set(''); return show('Clave incorrecta.'); }
    const j = await r.json().catch(() => null);
    if (!j?.ok) return show('No se pudo cargar (¿clave de admin?).');
    D = j; $('login').hidden = true; $('app').hidden = false;
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX', { timeZone: 'America/Cancun' })}`;
    $('kpis').innerHTML = [['Total', j.total, 'hl'], ...Object.entries(NAMES).map(([k, v]) => [v, j.byKind?.[k] || 0])].map(([k, v, c]) => `<div class="kpi ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
    render();
  }
  $('flt').addEventListener('change', render);
  $('csv').addEventListener('click', () => {
    if (!D) return; const c = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const L = [['Fecha', 'Actualizado', 'Categoría', 'Nombre', 'Correo', 'WhatsApp', 'Organización', 'País', 'Link', 'Detalle', 'Mensaje', 'Idioma'].map(c).join(',')].concat(rows().map((x) => [x.created_at, x.updated_at, NAMES[x.kind] || x.kind, x.name, x.email, x.phone, x.org, x.country, x.link, x.detail, x.message, x.lang].map(c).join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `tif2027-convocatorias${$('flt').value ? '-' + $('flt').value : ''}.csv`; a.click();
  });
  $('refresh').addEventListener('click', load);
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); tok.set($('key').value.trim()); $('key').value = ''; load(); });
  load();
})();
