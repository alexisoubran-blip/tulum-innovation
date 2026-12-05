// /socios — partner panel: a team lead creates VIP / Sales Ambassadors, gets their links ready to send,
// and follows their sales and the teams their VIPs activate (/vende/CODE).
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
  const short = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/, '');
  const ERR = {
    code_taken: 'Ese código ya existe. Prueba otro o déjalo vacío.', code_length: 'El código debe tener de 3 a 16 letras o números.',
    invalid_name: 'Escribe un nombre de 2 a 60 caracteres.', invalid_email: 'Correo inválido.', not_allowed: 'Tu acceso no permite esa acción.',
    recruiter_not_found: 'Ese VIP no está en tu equipo.', recruiter_not_vip: 'Ese código todavía no es VIP.',
  };
  let data = null, sortK = 'tickets', sortDir = -1, last = null;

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
  const copy = async (text, btn, label) => {
    try { await navigator.clipboard.writeText(text); } catch {}
    if (!btn) return; const t = label || btn.textContent; btn.textContent = 'Copiado ✓'; setTimeout(() => { btn.textContent = t; }, 1300);
  };

  // Ready-made messages: one for the new ambassador, one the VIP forwards to their community.
  const payLine = (email) => (email ? `Para cobrar, registra tus datos de pago en ${location.origin}/vende con el correo ${email}.` : 'Para cobrar, el equipo de TIF te pedirá tus datos de pago.');
  const welcome = (s, email) => s.vip
    ? `¡Hola ${s.name}! Ya eres Embajador VIP de Tulum Innovation Fest 🚀 (9–12 dic, IKAL Arena, Tulum)\n\n🎟️ Tu liga para vender: ${s.url}\nQuien compre con ella tiene 10% de descuento y tú ganas 25% de cada boleto pagado.\n\n👥 Tu liga para armar tu equipo: ${s.teamUrl}\nCada persona que se registre ahí gana su propio 25% y tú ganas 5% extra de todas sus ventas.\n\nAhorita te paso el texto listo para tu comunidad. ${payLine(email)}`
    : `¡Hola ${s.name}! Esta es tu liga de embajador de Tulum Innovation Fest 🚀 (9–12 dic, IKAL Arena, Tulum): ${s.url}\nQuien compre con ella tiene 10% de descuento y tú ganas 25% de cada boleto pagado. ${payLine(email)}`;
  const community = (s) => `🚀 TULUM INNOVATION FEST
DA 10%. GANA 25%.
📅 9–12 de diciembre · 📍 IKAL Arena, Tulum

${s.name} te invita a su equipo de embajadores: compartes el festival, tu gente ahorra 10% y tú ganas 25% de cada boleto pagado.

1️⃣ Regístrate en 30 segundos aquí 👉 ${s.teamUrl}
2️⃣ Recibe tu liga y tu código personal.
3️⃣ Comparte los flyers con un toque por WhatsApp o Instagram (hay uno para cada categoría y un guion de 30 segundos).

🎨 Opcional, haz tu propio flyer: https://canva.link/5dn5reswlyyukm4

💰 Comisiones solo por ventas reales, sobre lo pagado, por transferencia al cierre del festival.

Innovación, tecnología, startups, inversionistas, networking, regeneración y música. 🌴
@tuluminnovationfest`;

  async function load() {
    const j = await api({ action: 'partner-me' }).catch(() => null);
    if (!j) return;
    if (!j.ok) { showLogin(ERR[j.error] || 'No se pudo cargar el panel.'); return; }
    data = j;
    $('login').hidden = true; $('app').hidden = false;
    $('who').textContent = `Hola, ${j.partner.name}`;
    $('scope').textContent = j.partner.scope === 'all' ? 'Todos los embajadores' : 'Tu red';
    $('upd').textContent = `Actualizado ${new Date().toLocaleString('es-MX')} · solo cuentan órdenes pagadas`;
    $('how').innerHTML = `Quien compra con la liga de un embajador tiene <b>${j.percentOff}% de descuento</b> y el embajador gana <b>${j.commissionPct}%</b> de lo pagado. Un <b>VIP</b> además gana <b>${j.vipOverridePct}% extra</b> de lo que vende la gente que se registra con su liga de equipo (un solo nivel; ellos conservan su ${j.commissionPct}%). Las comisiones las paga el equipo de TIF al cierre del festival. Para cambiar comisiones, apagar una liga o registrar un pago, escríbele al equipo de TIF.`;
    const vips = j.sellers.filter((s) => s.vip && s.canEdit).sort((a, b) => a.name.localeCompare(b.name));
    const cur = $('recruiter').value;
    $('recruiter').innerHTML = '<option value="">Directo (sin VIP)</option>' + vips.map((s) => `<option value="${esc(s.code)}">${esc(s.name)} · ${esc(s.code)}</option>`).join('');
    $('recruiter').value = vips.some((s) => s.code === cur) ? cur : '';
    render();
  }

  function render() {
    const t = data.totals;
    $('kpis').innerHTML = [['Embajadores', t.affiliates], ['VIP', t.vips], ['Vendiendo', t.selling], ['Boletos', t.tickets], ['Ventas', mxn(t.revenueMxn)], ['Comisiones', mxn(t.earnedMxn)], ['Por pagar', mxn(t.pendingMxn), 'hl']]
      .map(([k, v, c]) => `<div class="kpi ${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('');
    const q = $('q').value.trim().toLowerCase();
    const list = data.sellers.filter((r) => !q || `${r.name} ${r.code} ${r.recruitedBy || ''} ${r.recruiterName || ''}`.toLowerCase().includes(q))
      .sort((a, b) => { const x = a[sortK] ?? -1, y = b[sortK] ?? -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sortDir; });
    $('rows').innerHTML = list.map((r) => {
      const wa = r.phone ? `<a class="wa" href="https://wa.me/${esc(r.phone.replace(/\D/g, ''))}" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="sub">—</span>';
      const tag = r.vip ? ' <span class="pill vip">VIP</span>' : (r.recruiterName ? `<span class="sub">Equipo de ${esc(r.recruiterName)}</span>` : '');
      const links = `<div class="links"><button class="copy" data-copy="${esc(r.url)}">/vende/${esc(r.code)} ⧉</button>${r.vip ? `<button class="copy" data-copy="${esc(r.teamUrl)}">/vende/${esc(r.code)} ⧉</button><button class="copy" data-msg="${esc(r.code)}">Mensaje comunidad ⧉</button>` : ''}</div>`;
      const team = r.vip ? `<b>${r.teamSize}</b><span class="sub">${r.teamTickets} boletos</span>` : '<span class="sub">—</span>';
      const earn = `${mxn(r.earnedMxn)}<span class="sub">${r.commissionPct ?? '—'}%${r.vip && r.overrideMxn ? ` + ${mxn(r.overrideMxn)} equipo` : ''}</span>`;
      const vipBtn = r.canEdit ? `<button class="btn mini" data-vip="${esc(r.code)}" data-on="${r.vip ? '0' : '1'}">${r.vip ? 'Quitar VIP' : 'Hacer VIP'}</button>` : '';
      return `<tr class="${r.active ? '' : 'off'}">
        <td><b>${esc(r.name)}</b>${tag}<span class="sub code">${esc(r.code)}</span></td>
        <td>${links}</td>
        <td>${wa}</td>
        <td class="num">${team}</td>
        <td class="num"><b>${r.tickets}</b></td><td class="num">${mxn(r.revenueMxn)}</td>
        <td class="num">${earn}</td>
        <td class="num">${mxn(r.paidMxn)}</td><td class="num ${r.pendingMxn > 0 ? 'pend' : ''}">${mxn(r.pendingMxn)}</td>
        <td>${r.hasPayoutInfo ? '<span class="pill ok">Completos</span>' : '<span class="pill no">Faltan</span>'}</td>
        <td><div class="links">${r.active ? '<span class="pill ok">Activa</span>' : '<span class="pill off">Apagada</span>'}${vipBtn}</div></td></tr>`;
    }).join('') || `<tr><td colspan="11" class="empty">${data.sellers.length ? 'Sin resultados.' : 'Aún no tienes embajadores. Crea el primero arriba.'}</td></tr>`;
    const nameOf = new Map(data.sellers.map((r) => [r.code, r.name]));
    $('orders').innerHTML = data.orders.map((o) => `<tr><td>${new Date(o.paidAt).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}</td><td class="code">${esc(o.code)}</td><td>${esc(nameOf.get(o.code) || '')}</td><td>${esc(o.product)}</td><td class="num">${o.quantity}</td><td class="num">${mxn(o.amountMxn)}</td></tr>`).join('')
      || '<tr><td colspan="6" class="empty">Todavía no hay ventas con ligas de tu red.</td></tr>';
  }

  $('rows').addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]'); if (c) return copy(c.dataset.copy, c);
    const msg = e.target.closest('[data-msg]');
    if (msg) { const s = data.sellers.find((x) => x.code === msg.dataset.msg); if (s) copy(community(s), msg); return; }
    const v = e.target.closest('[data-vip]'); if (!v) return;
    v.disabled = true;
    const j = await api({ action: 'partner-set-vip', code: v.dataset.vip, vip: v.dataset.on === '1' }).catch(() => null);
    v.disabled = false;
    if (!j?.ok) { alertBox(ERR[j?.error] || 'No se pudo cambiar.'); return; }
    load();
  });
  const alertBox = (t) => { $('newErr').hidden = false; $('newErr').textContent = t; $('newErr').scrollIntoView({ block: 'center', behavior: 'smooth' }); };

  const syncKind = () => { $('teamWrap').hidden = $('kind').value === 'vip'; };
  $('kind').addEventListener('change', syncKind); syncKind();

  $('newForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    $('newErr').hidden = true; $('result').hidden = true;
    const vip = f.kind.value === 'vip';
    const j = await api({ action: 'partner-create-seller', name: f.name.value, phone: f.phone.value, email: f.email.value, code: f.code.value, vip, recruiter: vip ? '' : f.recruiter.value }).catch(() => null);
    btn.disabled = false;
    if (!j?.ok) { alertBox(ERR[j?.error] || 'No se pudo crear la liga.'); return; }
    last = { name: j.name, code: j.code, url: j.url, vip: j.vip, teamUrl: j.teamUrl };
    $('resUrl').textContent = j.url;
    $('resTeamRow').hidden = !j.vip; $('resCommunity').hidden = !j.vip;
    if (j.vip) $('resTeam').textContent = j.teamUrl;
    const phone = f.phone.value.replace(/\D/g, '');
    $('resWa').href = `https://wa.me/${phone}?text=${encodeURIComponent(welcome(last, f.email.value.trim()))}`;
    $('result').hidden = false;
    copy(j.vip ? j.teamUrl : j.url);
    f.name.value = ''; f.phone.value = ''; f.email.value = ''; f.code.value = '';
    load();
  });
  $('result').addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy-from]'); if (b) return copy($(b.dataset.copyFrom).textContent, b);
    if (e.target.closest('#resCommunity') && last) copy(community(last), $('resCommunity'));
  });
  document.querySelectorAll('th[data-k]').forEach((th) => th.addEventListener('click', () => { const k = th.dataset.k; sortDir = sortK === k ? -sortDir : (k === 'name' ? 1 : -1); sortK = k; render(); }));
  $('q').addEventListener('input', () => data && render());
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => logout());
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); store.set($('key').value.trim()); load(); });
  store.get() ? load() : showLogin();
})();
