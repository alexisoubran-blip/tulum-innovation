// /admin/vendedores — seller control: sales, commission, payouts. Same admin token as /admin/speakers.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifAdminToken';
  const tok = { get() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mxn = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 });
  const ERR = { read_only: 'Tu clave es de solo lectura: puedes ver todo, pero no cambiar nada. Pídele a Alexis el cambio.', code_taken: 'Ese código ya existe.', code_length: 'El código debe tener de 3 a 16 letras o números.', invalid_name: 'Escribe un nombre.', invalid_commission: 'La comisión debe ser de 0 a 50%.', amount_above_pending: 'El monto es mayor a lo pendiente.', invalid_amount: 'Monto inválido.', invalid_email: 'Correo inválido.' };
  const ERR2 = { recruiter_not_vip: 'Ese código no es VIP. Primero márcalo como VIP.', recruiter_not_found: 'No existe ese código VIP.', recruiter_self: 'Un embajador no puede ser su propio VIP.' };
  Object.assign(ERR, ERR2);
  let data = { sellers: [], payouts: [] }, orders = [], partners = null, sortK = 'tickets', sortDir = -1;
  Object.assign(ERR, { partner_not_found: 'Ese socio no existe.' });

  async function api(body) {
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.get() }, body: JSON.stringify(body) });
    if (r.status === 401) { logout('Clave incorrecta o sesión vencida.'); throw new Error('401'); }
    return r.json();
  }
  function showLogin(err = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = err; $('token').focus(); }
  function logout(err = '') { tok.set(''); showLogin(err); }
  async function load() {
    const [j, s, pt] = await Promise.all([api({ action: 'sellers' }).catch(() => null), api({ action: 'sales' }).catch(() => null), api({ action: 'partners' }).catch(() => null)]);
    partners = pt?.ok ? pt.partners : null;
    if (!j) return;
    if (!j.ok) { $('app').hidden = false; $('kpis').innerHTML = `<div class="kpi"><span>Error</span><b>${esc(j.error || '—')}</b></div>`; return; }
    data = j; orders = (s?.sales || []).filter((o) => o.status === 'paid' && o.promoCode);
    $('login').hidden = true; $('app').hidden = false;
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX')} · solo cuentan órdenes pagadas`;
    if (j.role === 'view') $('upd').textContent += ' · 👀 Modo solo lectura (correos y teléfonos ocultos)';
    render(); renderPartners();
  }
  // Partner access (admin only): the personal link is shown once, here, and never stored in clear.
  function renderPartners() {
    $('partnersCard').hidden = !partners;
    if (!partners) return;
    $('partners').innerHTML = partners.map((p) => `<tr class="${p.active ? '' : 'off'}"><td><b>${esc(p.name)}</b><br><small style="color:var(--faint)">${esc(p.slug)}</small></td>
      <td><select class="field own" data-pscope="${esc(p.slug)}"><option value="own"${p.scope === 'own' ? ' selected' : ''}>Solo su equipo</option><option value="all"${p.scope === 'all' ? ' selected' : ''}>Todos</option><option value="whale"${p.scope === 'whale' ? ' selected' : ''}>Resultados Whale Tank</option></select></td>
      <td class="num">${p.affiliates}</td><td>${p.lastSeenAt ? new Date(p.lastSeenAt).toLocaleString('es-MX') : '<small style="color:var(--faint)">Nunca</small>'}</td>
      <td><button class="sw" role="switch" aria-checked="${p.active}" data-pact="${esc(p.slug)}"></button></td>
      <td><button class="btn mini" data-prot="${esc(p.slug)}">Nueva liga de acceso</button></td></tr>`).join('') || '<tr><td colspan="6" style="color:var(--faint)">Aún no hay socios con acceso.</td></tr>';
  }
  function showKey(name, url) {
    $('partnerMsg').className = 'msg';
    $('partnerMsg').innerHTML = `<div class="keybox"><span>Liga personal de <b>${esc(name)}</b> · cópiala ahora y mándasela por un canal privado; no se vuelve a mostrar.</span><code>${esc(url)}</code><button class="btn mini" type="button" data-keycopy="${esc(url)}">Copiar</button></div>`;
  }
  $('partnerMsg').addEventListener('click', (e) => { const b = e.target.closest('[data-keycopy]'); if (!b) return; navigator.clipboard?.writeText(b.dataset.keycopy).catch(() => {}); b.textContent = 'Copiada ✓'; });
  $('partnerForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    const j = await api({ action: 'partner-create', name: f.name.value, scope: f.scope.value }).catch(() => null);
    if (!j?.ok) { $('partnerMsg').className = 'msg bad'; $('partnerMsg').textContent = ERR[j?.error] || j?.error || 'Error'; return; }
    f.reset(); showKey(j.name, j.accessUrl); load();
  });
  $('partners').addEventListener('click', async (e) => {
    const r = e.target.closest('[data-prot]');
    if (r) {
      if (!confirm(`¿Generar una liga nueva para ${r.dataset.prot}? La anterior deja de funcionar.`)) return;
      const j = await api({ action: 'partner-rotate', slug: r.dataset.prot }).catch(() => null);
      if (j?.ok) { showKey(j.name, j.accessUrl); load(); } else alert(ERR[j?.error] || 'Error');
      return;
    }
    const a = e.target.closest('[data-pact]'); if (!a) return;
    const active = a.getAttribute('aria-checked') !== 'true';
    if (!active && !confirm(`¿Quitarle el acceso a ${a.dataset.pact}? Su liga deja de funcionar al instante.`)) return;
    const j = await api({ action: 'partner-update', slug: a.dataset.pact, active }).catch(() => null);
    if (!j?.ok) alert(ERR[j?.error] || 'Error'); load();
  });
  $('partners').addEventListener('change', async (e) => {
    const s = e.target.closest('[data-pscope]'); if (!s) return;
    const j = await api({ action: 'partner-update', slug: s.dataset.pscope, scope: s.value }).catch(() => null);
    if (!j?.ok) alert(ERR[j?.error] || 'Error'); load();
  });
  const ownerCell = (r) => {
    if (!partners) return `<small style="color:var(--faint)">${esc(r.owner || '—')}</small>`;
    return `<select class="field own" data-owner="${esc(r.code)}"><option value="">—</option>${partners.map((p) => `<option value="${esc(p.slug)}"${r.owner === p.slug ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  };
  const scope = () => data.sellers.filter((r) => !$('grp').value || r.tier === $('grp').value);
  function render() {
    const q = $('q').value.trim().toLowerCase(), only = $('only').value;
    const base = scope();
    const list = base.filter((r) => (!q || [r.name, r.code, r.phone, r.email].join(' ').toLowerCase().includes(q)) && (only !== 'sold' || r.tickets > 0) && (only !== 'pending' || r.pendingMxn > 0))
      .sort((a, b) => { const x = a[sortK] ?? -1, y = b[sortK] ?? -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sortDir; });
    const sum = (k) => base.reduce((n, r) => n + (Number(r[k]) || 0), 0);
    $('kpis').innerHTML = [['Vendedores', base.length], ['Con ventas', base.filter((r) => r.tickets > 0).length], ['Boletos', sum('tickets')], ['Ventas MXN', mxn(sum('revenueMxn'))], ['VIP', base.filter((r) => r.vip).length], ['Red 5%', mxn(sum('overrideMxn'))], ['Comisiones', mxn(sum('earnedMxn'))], ['Por pagar', mxn(sum('pendingMxn'))]]
      .map(([k, v]) => `<div class="kpi"><span>${k}</span><b>${v}</b></div>`).join('');
    // Where we pay each seller (CLABE comes masked for the read-only role).
    const payInfo = (r) => {
      const p = r.payout;
      if (!p) return '<br><small style="color:#ff9db8">Sin datos de pago</small>';
      const acct = p.clabe ? `${esc(p.bank || '')} · <button class="copy" data-copy="${esc(p.clabe)}">${esc(p.clabe)} ⧉</button>` : esc(p.abroadDetails || '•••');
      return `<br><small style="color:var(--faint)">💳 ${esc(p.holder)} · ${acct}</small>`;
    };
    // VIP column: VIPs get a switch + team summary + team link; everyone else, the VIP who activated them.
    const vipCell = (r) => {
      const sw = `<button class="sw vipsw" role="switch" title="VIP Ambassador" aria-checked="${Boolean(r.vip)}" data-vip="${esc(r.code)}"></button>`;
      if (r.vip || r.teamSize) return `${sw}<br><small style="color:var(--faint)">${r.teamSize} embajadores · ${r.teamTickets} boletos · ${mxn(r.teamRevenueMxn)}</small><br><button class="copy" data-copy="${location.origin}/vende/${esc(r.code)}">Liga de equipo ⧉</button>`;
      return `${sw} <input class="field rec" value="${esc(r.recruitedBy || '')}" placeholder="VIP" data-rec="${esc(r.code)}" title="${esc(r.recruiterName || 'Código del VIP que lo activó')}">`;
    };
    $('rows').innerHTML = list.map((r) => {
      const wa = r.phone ? `<a class="copy" href="https://wa.me/${esc(r.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener">WhatsApp</a>` : '';
      return `<tr class="${r.active ? '' : 'off'}">
      <td><b>${esc(r.name)}</b>${r.vip ? '<span class="vip">⭐ VIP</span>' : ''}${r.source === 'self-serve' ? '<span class="src">/vende</span>' : ''}<br><small style="color:var(--faint)">${esc(r.email || r.organization || '')}</small>${payInfo(r)}</td>
      <td class="code">${esc(r.code)}</td><td>${wa}</td>
      <td class="num"><b>${r.tickets}</b></td><td class="num">${mxn(r.revenueMxn)}</td>
      <td class="num"><input class="field pct" type="number" min="0" max="50" step="0.5" value="${r.commissionPct ?? ''}" placeholder="—" data-pct="${esc(r.code)}"></td>
      <td>${vipCell(r)}</td><td>${ownerCell(r)}</td>
      <td class="num">${mxn(r.earnedMxn)}${r.overrideMxn > 0 ? `<br><small style="color:var(--faint)">25%: ${mxn(r.ownCommissionMxn)} · red 5%: ${mxn(r.overrideMxn)}</small>` : ''}</td><td class="num">${mxn(r.paidMxn)}</td>
      <td class="num ${r.pendingMxn > 0 ? 'pend' : ''}">${mxn(r.pendingMxn)}</td>
      <td>${r.pendingMxn > 0 ? `<button class="btn mini" data-pay="${esc(r.code)}" data-amt="${r.pendingMxn}">Marcar pagado</button>` : ''}</td>
      <td><button class="copy" data-copy="${location.origin}/vende/${esc(r.code)}">/vende/${esc(r.code)} ⧉</button></td>
      <td><button class="sw" role="switch" aria-checked="${r.active}" data-code="${esc(r.code)}"></button></td></tr>`;
    }).join('') || '<tr><td colspan="14" style="color:var(--faint)">Aún no hay vendedores.</td></tr>';
    const codes = new Set(base.map((r) => r.code)); const nameOf = new Map(data.sellers.map((r) => [r.code, r.name]));
    $('orders').innerHTML = orders.filter((o) => codes.has(o.promoCode)).map((o) => `<tr><td>${new Date(o.paidAt || o.createdAt).toLocaleString('es-MX')}</td><td class="code">${esc(o.promoCode)}</td><td>${esc(nameOf.get(o.promoCode) || '')}</td><td>${esc(o.buyerName || '')}</td><td>${esc(o.passName || '')}</td><td class="num">${o.quantity}</td><td class="num">${mxn(o.amountMxn)}</td></tr>`).join('') || '<tr><td colspan="7" style="color:var(--faint)">Sin órdenes pagadas con código todavía.</td></tr>';
    $('payouts').innerHTML = data.payouts.filter((p) => codes.has(p.code)).map((p) => `<tr><td>${new Date(p.createdAt).toLocaleString('es-MX')}</td><td class="code">${esc(p.code)}</td><td class="num">${mxn(p.amountMxn)}</td><td>${esc(p.note || '')}</td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--faint)">Sin pagos registrados.</td></tr>';
  }
  $('rows').addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) { navigator.clipboard?.writeText(c.dataset.copy).catch(() => {}); c.textContent = 'Copiada ✓'; setTimeout(render, 1200); return; }
    const p = e.target.closest('[data-pay]');
    if (p) {
      const amt = prompt(`¿Cuánto le pagaste a ${p.dataset.pay}? (MXN)`, p.dataset.amt); if (!amt) return;
      const note = prompt('Nota (ej. transferencia, referencia):', '') || '';
      const j = await api({ action: 'seller-payout', code: p.dataset.pay, amountMxn: Number(amt), note }).catch(() => null);
      if (!j?.ok) alert(ERR[j?.error] || j?.error || 'Error'); return load();
    }
    const v = e.target.closest('[data-vip]');
    if (v) {
      const on = v.getAttribute('aria-checked') !== 'true';
      if (!confirm(on ? `¿Hacer VIP a ${v.dataset.vip}? Ganará 5% de las ventas de los embajadores que active.` : `¿Quitar VIP a ${v.dataset.vip}? Deja de ganar el 5% de su equipo.`)) return;
      const j = await api({ action: 'seller-vip', code: v.dataset.vip, vip: on }).catch(() => null);
      if (!j?.ok) alert(ERR[j?.error] || j?.error || 'Error'); return load();
    }
    const s = e.target.closest('.sw'); if (!s) return;
    const active = s.getAttribute('aria-checked') !== 'true';
    if (!active && !confirm(`¿Apagar ${s.dataset.code}? Dejará de funcionar en el checkout.`)) return;
    const j = await api({ action: 'promo-toggle', code: s.dataset.code, active }).catch(() => null);
    if (j?.ok) { const r = data.sellers.find((x) => x.code === j.code); if (r) r.active = j.active; }
    render();
  });
  $('rows').addEventListener('change', async (e) => {
    const ow = e.target.closest('[data-owner]');
    if (ow) {
      const j = await api({ action: 'seller-owner', code: ow.dataset.owner, owner: ow.value }).catch(() => null);
      if (!j?.ok) alert(ERR[j?.error] || j?.error || 'Error'); return load();
    }
    const rc = e.target.closest('[data-rec]');
    if (rc) {
      const j = await api({ action: 'seller-recruiter', code: rc.dataset.rec, recruiter: rc.value.trim() }).catch(() => null);
      if (!j?.ok) alert(ERR[j?.error] || j?.error || 'Error'); return load();
    }
    const i = e.target.closest('[data-pct]'); if (!i) return;
    const j = await api({ action: 'seller-commission', code: i.dataset.pct, pct: i.value === '' ? null : Number(i.value) }).catch(() => null);
    if (!j?.ok) alert(ERR[j?.error] || 'Error'); load();
  });
  $('bulkBtn').addEventListener('click', async () => {
    const v = $('bulkPct').value; if (v === '') return;
    if (!confirm(`¿Poner ${v}% de comisión a todos los vendedores de la comunidad?`)) return;
    const j = await api({ action: 'seller-commission', tier: 'Comunidad', pct: Number(v) }).catch(() => null);
    $('bulkMsg').className = 'msg' + (j?.ok ? '' : ' bad'); $('bulkMsg').textContent = j?.ok ? `Listo: ${j.updated} vendedores con ${j.pct}%.` : (ERR[j?.error] || 'Error');
    load();
  });
  $('newForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target;
    const j = await api({ action: 'seller-create', name: f.name.value, code: f.code.value, phone: f.phone.value, commissionPct: f.commissionPct.value, recruiter: f.recruiter.value.trim(), vip: f.vip.checked }).catch(() => null);
    $('newMsg').className = 'msg' + (j?.ok ? '' : ' bad');
    $('newMsg').textContent = j?.ok ? `Listo: ${j.url}${j.teamUrl ? ` · Liga de equipo: ${j.teamUrl}` : ''}` : (ERR[j?.error] || j?.error || 'Error');
    if (j?.ok) { navigator.clipboard?.writeText(j.url).catch(() => {}); f.reset(); load(); }
  });
  document.querySelectorAll('th[data-k]').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; sortDir = sortK === k ? -sortDir : (['name', 'code'].includes(k) ? 1 : -1); sortK = k; render(); }));
  ['q', 'grp', 'only'].forEach((id) => $(id).addEventListener('input', render));
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => logout());
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); tok.set($('token').value.trim()); load(); });
  $('csv').addEventListener('click', () => {
    const cols = [['Vendedor', 'name'], ['Código', 'code'], ['Origen', 'source'], ['Email', 'email'], ['WhatsApp', 'phone'], ['Boletos', 'tickets'], ['Órdenes', 'orders'], ['Ventas MXN', 'revenueMxn'], ['Comisión %', 'commissionPct'], ['VIP', (r) => r.vip ? 'Sí' : ''], ['Referido por', 'recruitedBy'], ['Compradores distintos', 'buyers'], ['Red 5% desbloqueada', (r) => r.networkUnlocked ? 'Sí' : ''], ['Embajadores en su red', (r) => r.teamSize || ''], ['Ventas de su red MXN', (r) => r.teamRevenueMxn || ''], ['Comisión propia MXN', 'ownCommissionMxn'], ['Red 5% MXN', 'overrideMxn'], ['Comisión MXN', 'earnedMxn'], ['Pagado MXN', 'paidMxn'], ['Por pagar MXN', 'pendingMxn'], ['Activo', (r) => r.active ? 'Sí' : 'No'], ['Socio', (r) => r.owner || ''], ['Liga', (r) => `${location.origin}/vende/${r.code}`], ['Titular', (r) => r.payout?.holder || ''], ['Banco', (r) => r.payout?.bank || ''], ['CLABE', (r) => (r.payout?.clabe ? `'${r.payout.clabe}` : '')], ['Pago fuera de México', (r) => r.payout?.abroadDetails || '']];
    const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [cols.map((c) => c[0]).join(','), ...scope().map((r) => cols.map(([, k]) => cell(typeof k === 'function' ? k(r) : r[k])).join(','))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `vendedores-tif-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  });
  tok.get() ? load() : showLogin();
})();
