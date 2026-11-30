// /socios — partner panel: a team lead sees their affiliates' sales and creates affiliate links.
// The personal key arrives in the URL fragment (#k=…), never sent to the server as part of the URL.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifPartnerKey';
  const store = {
    get() { try { return localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || ''; } catch { return ''; } },
    set(v) { try { if (v) localStorage.setItem(KEY, v); else { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } } catch {} },
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mxn = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 0 });
  const ERR = {
    code_taken: 'Ese código ya existe. Prueba otro o déjalo vacío.', code_length: 'El código debe tener de 3 a 16 letras o números.',
    invalid_name: 'Escribe un nombre de 2 a 60 caracteres.', invalid_email: 'Correo inválido.', not_allowed: 'Tu acceso no permite esa acción.',
  };
  let data = null, sortK = 'tickets', sortDir = -1;

  // Personal link: /socios#k=tifp_… → save it on this device and clean the address bar.
  const m = location.hash.match(/k=(tifp_[A-Za-z0-9_-]+)/);
  if (m) { store.set(m[1]); history.replaceState(null, '', location.pathname); }

  async function api(body) {
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + store.get() }, body: JSON.stringify(body) });
    if (r.status === 401) { logout('Tu acceso no es válido o fue desactivado. Pídele una liga nueva al equipo de TIF.'); throw new Error('401'); }
    return r.json();
  }
  function showLogin(err = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = err; $('key').focus(); }
  function logout(err = '') { store.set(''); showLogin(err); }

  async function load() {
    const j = await api({ action: 'partner-me' }).catch(() => null);
    if (!j) return;
    if (!j.ok) { showLogin(ERR[j.error] || 'No se pudo cargar el panel.'); return; }
    data = j;
    $('login').hidden = true; $('app').hidden = false;
    $('who').textContent = `Hola, ${j.partner.name}`;
    $('scope').textContent = j.partner.scope === 'all' ? 'Todos los afiliados' : 'Tu equipo';
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX')} · solo cuentan órdenes pagadas`;
    $('how').innerHTML = `Cada compra con la liga de un afiliado le da <b>${j.percentOff}% de descuento</b> al comprador y <b>${j.commissionPct}% de comisión</b> al afiliado sobre lo pagado. Las comisiones las paga el equipo de TIF; aquí ves cuánto lleva cada quien. Para cambiar comisiones, apagar una liga o registrar un pago, escríbele al equipo de TIF.`;
    render();
  }

  function render() {
    const t = data.totals;
    $('kpis').innerHTML = [['Afiliados', t.affiliates], ['Vendiendo', t.selling], ['Boletos', t.tickets], ['Ventas', mxn(t.revenueMxn)], ['Comisiones', mxn(t.earnedMxn)], ['Por pagar', mxn(t.pendingMxn), 'hl']]
      .map(([k, v, c]) => `<div class="kpi ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
    const q = $('q').value.trim().toLowerCase();
    const list = data.sellers.filter((r) => !q || `${r.name} ${r.code}`.toLowerCase().includes(q))
      .sort((a, b) => { const x = a[sortK] ?? -1, y = b[sortK] ?? -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sortDir; });
    $('rows').innerHTML = list.map((r) => {
      const wa = r.phone ? `<a class="wa" href="https://wa.me/${esc(r.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="sub">—</span>';
      return `<tr class="${r.active ? '' : 'off'}">
        <td><b>${esc(r.name)}</b><span class="sub code">${esc(r.code)}</span></td>
        <td><button class="copy" data-copy="${esc(r.url)}">/s/${esc(r.code)} ⧉</button></td>
        <td>${wa}</td>
        <td class="num"><b>${r.tickets}</b></td><td class="num">${mxn(r.revenueMxn)}</td>
        <td class="num">${mxn(r.earnedMxn)}<span class="sub">${r.commissionPct ?? '—'}%</span></td>
        <td class="num">${mxn(r.paidMxn)}</td><td class="num ${r.pendingMxn > 0 ? 'pend' : ''}">${mxn(r.pendingMxn)}</td>
        <td>${r.hasPayoutInfo ? '<span class="pill ok">Completos</span>' : '<span class="pill no">Faltan</span>'}</td>
        <td>${r.active ? '<span class="pill ok">Activa</span>' : '<span class="pill off">Apagada</span>'}</td></tr>`;
    }).join('') || `<tr><td colspan="10" class="empty">${data.sellers.length ? 'Sin resultados.' : 'Aún no tienes afiliados. Crea el primero arriba.'}</td></tr>`;
    const nameOf = new Map(data.sellers.map((r) => [r.code, r.name]));
    $('orders').innerHTML = data.orders.map((o) => `<tr><td>${new Date(o.paidAt).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}</td><td class="code">${esc(o.code)}</td><td>${esc(nameOf.get(o.code) || '')}</td><td>${esc(o.product)}</td><td class="num">${o.quantity}</td><td class="num">${mxn(o.amountMxn)}</td></tr>`).join('')
      || '<tr><td colspan="6" class="empty">Todavía no hay ventas con ligas de tus afiliados.</td></tr>';
  }

  $('rows').addEventListener('click', (e) => {
    const c = e.target.closest('[data-copy]'); if (!c) return;
    navigator.clipboard?.writeText(c.dataset.copy).catch(() => {});
    const t = c.textContent; c.textContent = 'Copiada ✓'; setTimeout(() => { c.textContent = t; }, 1200);
  });
  $('newForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const btn = f.querySelector('button'); btn.disabled = true;
    $('newErr').hidden = true; $('result').hidden = true;
    const j = await api({ action: 'partner-create-seller', name: f.name.value, phone: f.phone.value, email: f.email.value, code: f.code.value }).catch(() => null);
    btn.disabled = false;
    if (!j?.ok) { $('newErr').hidden = false; $('newErr').textContent = ERR[j?.error] || 'No se pudo crear la liga.'; return; }
    $('resUrl').textContent = j.url;
    const phone = f.phone.value.replace(/\D/g, '');
    const pay = f.email.value.trim() ? `Para cobrar, registra tus datos de pago en ${location.origin}/vende con el correo ${f.email.value.trim()}.` : 'Para cobrar, el equipo de TIF te pedirá tus datos de pago.';
    const text = `¡Hola ${j.name}! Esta es tu liga de afiliado de Tulum Innovation Fest: ${j.url}\nQuien compre con ella tiene 10% de descuento y tú ganas comisión por cada venta pagada. ${pay}`;
    $('resWa').href = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    $('result').hidden = false;
    navigator.clipboard?.writeText(j.url).catch(() => {});
    f.reset(); load();
  });
  $('resCopy').addEventListener('click', () => { navigator.clipboard?.writeText($('resUrl').textContent).catch(() => {}); $('resCopy').textContent = 'Copiada ✓'; setTimeout(() => { $('resCopy').textContent = 'Copiar liga'; }, 1200); });
  document.querySelectorAll('th[data-k]').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; sortDir = sortK === k ? -sortDir : (k === 'name' ? 1 : -1); sortK = k; render(); }));
  $('q').addEventListener('input', () => data && render());
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => logout());
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); store.set($('key').value.trim()); load(); });
  store.get() ? load() : showLogin();
})();
