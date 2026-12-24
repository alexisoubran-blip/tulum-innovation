// /vende: create a community code. Only the code goes into the shared URL; buyer data never does.
(() => {
  const $ = (id) => document.getElementById(id);
  const form = $('vdForm');
  const es = () => (document.documentElement.getAttribute('data-lang') || 'es') === 'es';
  const push = (o) => { try { (window.dataLayer = window.dataLayer || []).push(o); } catch {} };
  const MSG = {
    invalid_name: ['Write your name (3–60 characters).', 'Escribe tu nombre (3 a 60 caracteres).'],
    invalid_email: ['Check your email.', 'Revisa tu correo.'],
    invalid_email_domain: ['That email domain can’t receive mail.', 'Ese dominio de correo no recibe mensajes.'],
    invalid_phone: ['Check your WhatsApp number: pick your country and write the number without the country code.', 'Revisa tu WhatsApp: elige tu país y escribe el número sin la lada.'],
    mail_suggest: ['Check your email: tap “Yes, fix it” or “No, it’s right” under it.', 'Revisa tu correo: toca “Sí, corregir” o “No, está bien” debajo.'],
    code_length: ['Your code needs 4 to 16 letters or numbers.', 'Tu código necesita de 4 a 16 letras o números.'],
    code_reserved: ['That code is reserved. Try another one.', 'Ese código está reservado. Prueba otro.'],
    code_taken: ['That code is taken. Try another one (add your name or a number).', 'Ese código ya existe. Prueba otro (agrega tu nombre o un número).'],
    ticket_required: ['Ambassadors start with their ticket: buy your pass and your link arrives automatically with it.', 'Para ser embajador primero compra tu boleto: tu link llega en automático con tu compra.'],
    email_has_code: ['This email already has a code. Use “Already have a code?” below to see it.', 'Este correo ya tiene un código. Búscalo abajo en “¿Ya tienes código?”.'],
    terms: ['Please accept the conditions.', 'Acepta las condiciones para continuar.'],
    invalid_holder: ['Write the account holder’s name.', 'Escribe el nombre del titular de la cuenta.'],
    invalid_clabe: ['That CLABE isn’t valid. It has 18 digits; check it in your bank app.', 'Esa CLABE no es válida. Son 18 dígitos; revísala en la app de tu banco.'],
    invalid_abroad: ['Tell us how to pay you (8 to 300 characters).', 'Dinos cómo pagarte (8 a 300 caracteres).'],
    payout_exists: ['Your payment details are already saved. To change them, message the team.', 'Tus datos de pago ya están guardados. Para cambiarlos, escríbele al equipo.'],
    invalid_request: ['We could not validate the form. Reload the page and try again.', 'No pudimos validar el formulario. Recarga la página e intenta de nuevo.'],
    rate_limited: ['Too many tries. Wait a minute and try again.', 'Demasiados intentos. Espera un minuto e intenta de nuevo.'],
    generic: ['Something went wrong. Try again in a moment.', 'Algo salió mal. Intenta de nuevo en un momento.'],
  };
  const say = (k, st) => { const m = MSG[k] || MSG.generic; $('vdErr').textContent = (es() ? m[1] : m[0]) + (MSG[k] ? '' : ` (${k || 'http ' + (st || '?')})`); $('vdErr').hidden = false; };
  // One message and one 30-second script per pillar, so every seller shares the same campaign.
  const COPY = {
    all: {
      es: ['¡Vente a Tulum Innovation Fest! 4 días de charlas, inversionistas, Whale Tank y fiesta en la selva. 9–12 dic en IKAL Arena, Tulum.', 'Voy a estar en Tulum Innovation Fest, del 9 al 12 de diciembre en IKAL Arena. No es solo una conferencia ni solo un festival: son charlas de día, inversionistas, Whale Tank y noches en la selva con el sax de Pink Floyd en vivo. Con mi código {CODE} tienes 10% de descuento. El link está aquí abajo.'],
      en: ['Join me at Tulum Innovation Fest! 4 days of talks, investors, Whale Tank and a party in the jungle. Dec 9–12 at IKAL Arena, Tulum.', "I'll be at Tulum Innovation Fest, December 9–12 at IKAL Arena. It's not just a conference and not just a festival: talks by day, investors, Whale Tank and jungle nights with Pink Floyd's sax live. My code {CODE} gets you 10% off. Link below."],
    },
    party: {
      es: ['🎷 El sax de Pink Floyd en vivo en plena selva: Scott Page abre Tulum Innovation Fest el miércoles 9 de diciembre en IKAL Arena, y el sábado 12 cerramos con la Full Tulum Party.', 'El miércoles 9 de diciembre, Scott Page, el saxofonista de Pink Floyd, toca en vivo en la selva de Tulum: Pink Floyd Music Experience en IKAL Arena. Y el sábado 12 cerramos con la Full Tulum Party, con Selva, Magnetic y Yaku Means Water. Las fiestas vienen incluidas en el pase. Con mi código {CODE} tienes 10% de descuento. Nos vemos en la pista.'],
      en: ["🎷 Pink Floyd's sax live in the jungle: Scott Page opens Tulum Innovation Fest on Wednesday, December 9 at IKAL Arena, and on Saturday the 12th we close with the Full Tulum Party.", "On Wednesday, December 9, Scott Page, Pink Floyd's saxophonist, plays live in the Tulum jungle: the Pink Floyd Music Experience at IKAL Arena. And on Saturday the 12th we close with the Full Tulum Party, with Selva, Magnetic and Yaku Means Water. The parties are included in the pass. My code {CODE} gets you 10% off. See you on the dance floor."],
    },
    talks: {
      es: ['Más de 80 speakers, inversionistas y mentores en Tulum: IA, finanzas, ciudades del futuro y el futuro de Tulum. 9–12 dic en IKAL Arena.', 'Del 9 al 12 de diciembre hay charlas que valen la pena en Tulum: IA, finanzas, ciudades del futuro y cómo hacer de Tulum un mejor lugar. Más de 80 speakers, inversionistas y mentores en IKAL Arena. Con mi código {CODE} tienes 10% de descuento. Escoge tus charlas y vente.'],
      en: ['80+ speakers, investors and mentors in Tulum: AI, finance, future cities and the future of Tulum. Dec 9–12 at IKAL Arena.', "From December 9 to 12 there are talks worth hearing in Tulum: AI, finance, future cities and how to make Tulum a better place. 80+ speakers, investors and mentors at IKAL Arena. My code {CODE} gets you 10% off. Pick your talks and come."],
    },
    networking: {
      es: ['Inversionistas, fondos y founders en el mismo lugar: Whale Tank, rondas de US$150K a US$3M y networking en la selva. 9–12 dic, IKAL Arena, Tulum.', 'Si buscas capital, socios o clientes, el 9 al 12 de diciembre tienes que estar en Tulum. En Whale Tank, cinco startups presentan rondas de US$150K a US$3M frente a fondos, ángeles y family offices, y los inversionistas están en la sala. Con mi código {CODE} tienes 10% de descuento.'],
      en: ['Investors, funds and founders in one place: Whale Tank, rounds from US$150K to US$3M and networking in the jungle. Dec 9–12, IKAL Arena, Tulum.', "If you're looking for capital, partners or clients, be in Tulum December 9–12. At Whale Tank, five startups pitch rounds from US$150K to US$3M to funds, angels and family offices, and the investors are in the room. My code {CODE} gets you 10% off."],
    },
    regen: {
      es: ['¿Quieres hacer algo por Tulum? Charlas y comunidad sobre regeneración y el futuro de la ciudad. 9–12 dic en IKAL Arena.', 'Tulum está cambiando y nos toca decidir hacia dónde. Del 9 al 12 de diciembre, en IKAL Arena, hablamos de regeneración, comunidad y economía local con la gente que lo está haciendo. Con mi código {CODE} tienes 10% de descuento. Si vives en Tulum, pregunta por Community Access.'],
      en: ['Want to do something for Tulum? Talks and community on regeneration and the future of the city. Dec 9–12 at IKAL Arena.', "Tulum is changing and it's up to us where it goes. From December 9 to 12 at IKAL Arena we talk regeneration, community and the local economy with the people doing it. My code {CODE} gets you 10% off. If you live in Tulum, ask about Community Access."],
    },
  };
  // CLABE check digit (weights 3,7,1) and bank name, so typos are caught before sending.
  const BANKS = { '002': 'Banamex', '012': 'BBVA', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank', '058': 'Banregio', '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '646': 'STP', '638': 'Nu México', '722': 'Mercado Pago' };
  const clabeOk = (d) => { if (!/^\d{18}$/.test(d)) return false; let s = 0; for (let i = 0; i < 17; i++) s += (Number(d[i]) * [3, 7, 1][i % 3]) % 10; return (10 - (s % 10)) % 10 === Number(d[17]); };
  const wirePay = (f) => {
    const ab = f.querySelector('.vd-abroad'), mx = f.querySelector('.vd-mx'), hint = f.querySelector('.vd-bank');
    f.isAbroad.addEventListener('change', () => { ab.hidden = !f.isAbroad.checked; mx.hidden = f.isAbroad.checked; });
    f.clabe.addEventListener('input', () => {
      const d = f.clabe.value.replace(/\D/g, '');
      hint.classList.remove('bad');
      if (d.length < 18) { hint.textContent = d.length ? `${d.length}/18` : ''; return; }
      if (clabeOk(d)) hint.textContent = `✓ ${BANKS[d.slice(0, 3)] || (es() ? 'CLABE válida' : 'Valid CLABE')}`;
      else { hint.textContent = es() ? 'Revisa la CLABE' : 'Check the CLABE'; hint.classList.add('bad'); }
    });
  };
  const payBody = (f) => (f.isAbroad.checked ? { holder: f.holder.value, abroad: f.abroad.value } : { holder: f.holder.value, clabe: f.clabe.value.replace(/\D/g, '') });
  const payCheck = (f) => {
    if (f.holder.value.trim().length < 3) return 'invalid_holder';
    if (f.isAbroad.checked) return f.abroad.value.trim().length < 8 ? 'invalid_abroad' : null;
    return clabeOk(f.clabe.value.replace(/\D/g, '')) ? null : 'invalid_clabe';
  };
  wirePay(form);
  // WhatsApp: country selector (auto-detected) + national number; pasting +52… or 52… picks the country.
  const cc = form.cc, phoneHint = $('vdPhoneHint');
  const optOf = (iso) => cc.querySelector(`option[value="${iso}"]`);
  (() => {
    let iso = null;
    try { for (const l of navigator.languages || [navigator.language]) { const r = (l.split('-')[1] || '').toUpperCase(); if (r && optOf(r)) { iso = r; break; } } } catch {}
    if (!iso) { try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; const T = { 'America/Mexico_City': 'MX', 'America/Cancun': 'MX', 'America/Merida': 'MX', 'America/Monterrey': 'MX', 'America/Tijuana': 'MX', 'America/Bogota': 'CO', 'America/Lima': 'PE', 'America/Santiago': 'CL', 'America/Caracas': 'VE', 'America/Sao_Paulo': 'BR', 'America/Montevideo': 'UY', 'Europe/Madrid': 'ES', 'Europe/London': 'GB', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Rome': 'IT', 'Asia/Dubai': 'AE' }; iso = T[tz] || (tz.startsWith('America/Argentina') ? 'AR' : /^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix)/.test(tz) ? 'US' : null); } catch {} }
    cc.value = iso || 'MX';
  })();
  const sel = () => cc.selectedOptions[0];
  const fullPhone = () => {
    let raw = form.phone.value.trim(); let d = raw.replace(/\D/g, '');
    const o = sel(); const code = (o.dataset.cc || '').replace('+', '');
    if (raw.startsWith('+') || raw.startsWith('00')) { if (raw.startsWith('00')) d = d.slice(2); return { e164: `+${d}`, n: d.length, ok: d.length >= 8 && d.length <= 15 }; }
    if (!code) return { e164: `+${d}`, n: d.length, ok: d.length >= 8 && d.length <= 15 };
    if (o.value === 'MX') { d = d.replace(/^(044|045)/, ''); if (d.length === 12 && d.startsWith('52')) d = d.slice(2); if (d.length === 13 && d.startsWith('521')) d = d.slice(3); }
    else if (d.length > Number(o.dataset.max) && d.startsWith(code)) d = d.slice(code.length);
    if (d.length > Number(o.dataset.max) && d.startsWith('0')) d = d.replace(/^0+/, '');
    return { e164: `+${code}${d}`, n: d.length, ok: d.length >= Number(o.dataset.min) && d.length <= Number(o.dataset.max) };
  };
  const checkPhone = (final) => {
    const raw = form.phone.value.trim();
    // Pasted with country code: select that country automatically.
    const m = raw.replace(/[\s()-]/g, '').match(/^\+(\d{1,3})/);
    if (m) { const hit = [...cc.options].find((o) => o.dataset.cc && raw.replace(/[\s()-]/g, '').startsWith(o.dataset.cc) && (o.value !== 'CA' && o.value !== 'DO')); if (hit && hit !== sel()) { cc.value = hit.value; form.phone.value = raw.replace(/[\s()-]/g, '').slice(hit.dataset.cc.length); } }
    const f = fullPhone(); phoneHint.className = 'vd-hint';
    if (!form.phone.value.trim()) { phoneHint.textContent = ''; return false; }
    if (f.ok) { phoneHint.textContent = `✓ ${f.e164}`; phoneHint.classList.add('ok'); return true; }
    if (final || f.n >= Number(sel().dataset.max || 15)) { const o = sel(); phoneHint.textContent = o.value === 'MX' ? (es() ? 'Son 10 dígitos en México (ej. 984 123 4567).' : 'Mexican numbers have 10 digits (e.g. 984 123 4567).') : (es() ? `Revisa el número (${o.dataset.min === o.dataset.max ? o.dataset.min : `${o.dataset.min}–${o.dataset.max}`} dígitos sin lada).` : `Check the number (${o.dataset.min === o.dataset.max ? o.dataset.min : `${o.dataset.min}–${o.dataset.max}`} digits without country code).`); phoneHint.classList.add('bad'); }
    else phoneHint.textContent = '';
    return false;
  };
  form.phone.addEventListener('input', () => checkPhone(false));
  form.phone.addEventListener('blur', () => checkPhone(true));
  cc.addEventListener('change', () => { checkPhone(Boolean(form.phone.value.trim())); form.phone.focus(); });
  // Email: format check + "did you mean…?" for common typos (gmial.com, hotmal.com, .con…).
  const mailHint = $('vdMailHint');
  const DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.com.mx', 'icloud.com', 'live.com', 'live.com.mx', 'hotmail.es', 'outlook.es', 'me.com', 'msn.com', 'protonmail.com', 'proton.me', 'prodigy.net.mx', 'aol.com', 'gmx.com'];
  const lev = (a, b) => { const m = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length]; };
  const MAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
  let mailSuggest = null, mailKept = '';
  const checkMail = (final) => {
    const v = form.email.value.trim().toLowerCase();
    if (mailSuggest && mailHint.dataset.for === v && v !== mailKept) return false; // same typo already offered: keep the buttons
    mailHint.className = 'vd-hint'; mailHint.textContent = ''; mailSuggest = null; mailHint.dataset.for = v;
    if (!v) return false;
    if (!MAIL_RE.test(v)) { if (final) { mailHint.textContent = es() ? 'Revisa tu correo: falta algo (ej. nombre@gmail.com).' : 'Check your email: something is missing (e.g. name@gmail.com).'; mailHint.classList.add('bad'); } return false; }
    const [user, dom] = v.split('@');
    let fix = dom.replace(/\.(con|cmo|ocm|vom|xom|comm|co)$/, (x) => (/^(gmail|hotmail|outlook|yahoo|icloud|live)\./.test(dom) ? '.com' : x));
    if (!DOMAINS.includes(fix)) { let best = null, bd = 3; for (const d of DOMAINS) { const k = lev(fix, d); if (k < bd) { bd = k; best = d; } } if (best && bd <= 2) fix = best; }
    if (fix !== dom && v !== mailKept) {
      mailSuggest = `${user}@${fix}`;
      mailHint.classList.add('bad');
      mailHint.append(es() ? `¿Quisiste decir ${mailSuggest}?` : `Did you mean ${mailSuggest}?`);
      const yes = document.createElement('button'); yes.type = 'button'; yes.textContent = es() ? 'Sí, corregir' : 'Yes, fix it';
      yes.onclick = () => { form.email.value = mailSuggest; checkMail(true); };
      const no = document.createElement('button'); no.type = 'button'; no.textContent = es() ? 'No, está bien' : 'No, it’s right';
      no.onclick = () => { mailKept = v; checkMail(true); };
      // Keep focus on the email field while tapping, so its blur doesn't redraw the buttons mid-tap.
      [yes, no].forEach((b) => { b.addEventListener('mousedown', (e) => e.preventDefault()); b.addEventListener('pointerdown', (e) => e.preventDefault()); });
      mailHint.append(yes, no);
      return false;
    }
    mailHint.textContent = '✓'; mailHint.classList.add('ok'); return true;
  };
  form.email.addEventListener('blur', () => checkMail(true));
  form.email.addEventListener('input', () => { if (mailHint.classList.contains('bad') || mailHint.classList.contains('ok')) checkMail(false); });
  // VIP Ambassador Network: /vende/CODE (or /vende?team=CODE) credits the VIP who invited you (one level, 5% for them, nothing off your 25%).
  let team = '';
  try { team = (new URLSearchParams(location.search).get('team') || (location.pathname.match(/^\/vende\/([A-Za-z0-9]{3,24})\/?$/) || [])[1] || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24); } catch {}
  if (team) {
    fetch(`/api/challenge/speaker?code=${encodeURIComponent(team)}`).then((r) => r.json()).then((d) => {
      if (!d.ok || !d.vip) { team = ''; return; }
      const box = $('vdTeam'); const b = document.createElement('b'); b.textContent = d.name;
      const draw = () => { box.textContent = ''; box.append(es() ? 'Te invita ' : 'Invited by ', b, es() ? ' · VIP Ambassador. Tu código quedará en su equipo; tú ganas tu 25% completo.' : ' · VIP Ambassador. Your code joins their team; you keep your full 25%.'); };
      draw(); box.hidden = false;
      new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang'] });
      push({ event: 'vip_team_link_open', tif_vip_code: team });
    }).catch(() => { team = ''; });
  }
  // Flyers per pillar link here with ?pillar=party|talks|networking|regen to preselect it.
  try { const pre = new URLSearchParams(location.search).get('pillar'); const r = pre && form.querySelector(`input[name=pillar][value="${pre.replace(/[^a-z]/g, '')}"]`); if (r) r.checked = true; } catch {}
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('vdErr').hidden = true;
    if (!checkMail(true)) { form.email.focus(); return say(mailSuggest ? 'mail_suggest' : 'invalid_email'); }
    if (!checkPhone(true)) { form.phone.focus(); return say('invalid_phone'); }
    { const bad = payCheck(form); if (bad) return say(bad); }
    if (!form.ok.checked) return say('terms');
    const btn = $('vdBtn'); btn.disabled = true;
    try {
      const r = await fetch('/api/challenge/create-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: form.name.value, email: form.email.value, phone: fullPhone().e164, pillar: form.pillar.value, ...(team ? { team } : {}), ...payBody(form) }) });
      const d = await r.json().catch(() => ({}));
      if (!d.ok) { btn.disabled = false; return say(d.error, r.status); }
      const url = d.url.replace('https://www.', '');
      $('vdCode').textContent = d.code;
      $('vdUrl').value = url;
      const [, script] = (COPY[form.pillar.value] || COPY.all)[es() ? 'es' : 'en'];
      // WhatsApp sends the full 30-second message (the one sellers liked best) plus the link.
      const msg = `${script.replace('{CODE}', d.code)}\n\n👉 https://${url}`;
      $('vdScript').textContent = script.replace('{CODE}', d.code);
      $('vdWa').href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
      form.hidden = true; $('vdDone').hidden = false;
      push({ event: 'community_code_created', tif_promo_code: d.code, tif_pillar: form.pillar.value });
    } catch (err) { btn.disabled = false; say('network'); }
  });
  $('vdScriptCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('vdScript').textContent); } catch {}
    $('vdScriptCopy').textContent = es() ? '¡Copiado!' : 'Copied!';
  });
  $('vdCopy').addEventListener('click', async () => {
    const v = `https://${$('vdUrl').value}`;
    try { await navigator.clipboard.writeText(v); } catch { $('vdUrl').select(); document.execCommand('copy'); }
    $('vdCopy').textContent = es() ? '¡Copiado!' : 'Copied!';
  });
  // Commission summary for the lookup (earned, paid, pending), same numbers the TIF team sees.
  const mxn = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MXN';
  function earn(e) {
    if (!e) return [];
    const box = document.createElement('span'); box.className = 'vd-earn';
    const row = (k, v, strong) => { const p = document.createElement('span'); p.className = 'vd-earn-row'; const a = document.createElement('span'); a.textContent = k; const b = document.createElement(strong ? 'b' : 'span'); b.textContent = v; p.append(a, b); return p; };
    box.append(row(es() ? 'Comisión generada' : 'Commission earned', mxn(e.earnedMxn), true));
    if (e.networkMxn > 0) box.append(row(es() ? '· de ellas, por tu equipo (5%)' : '· of which from your team (5%)', mxn(e.networkMxn)));
    box.append(row(es() ? 'Pagado' : 'Paid', mxn(e.paidMxn)), row(es() ? 'Por pagar' : 'Pending', mxn(e.pendingMxn), true));
    return [box, document.createElement('br')];
  }
  // "Already have a code?": find your link and sales with your email.
  const find = $('vdFind');
  if (find && location.hash === '#mi-codigo') setTimeout(() => { find.scrollIntoView({ behavior: 'smooth', block: 'center' }); find.email?.focus(); }, 300);
  find?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('vdFound'); out.hidden = false; out.textContent = '…';
    try {
      const r = await fetch('/api/challenge/my-code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: find.email.value }) });
      const d = await r.json().catch(() => ({}));
      if (!d.ok) { out.textContent = d.error === 'invalid_email' ? (es() ? 'Revisa tu correo.' : 'Check your email.') : (es() ? 'No encontramos un código con ese correo. Ármalo arriba en 30 segundos.' : 'No code found for that email. Create one above in 30 seconds.'); return; }
      const url = d.url.replace('https://www.', '');
      out.innerHTML = '';
      const b = document.createElement('b'); b.textContent = d.code;
      const a = document.createElement('a'); a.href = d.url; a.textContent = url; a.target = '_blank'; a.rel = 'noopener';
      out.append(es() ? 'Tu código: ' : 'Your code: ', b, ' · ', a, document.createElement('br'),
        es() ? `Ventas pagadas: ${d.orders} (${d.tickets} ${d.tickets === 1 ? 'pase' : 'pases'})` : `Paid sales: ${d.orders} (${d.tickets} ${d.tickets === 1 ? 'pass' : 'passes'})`,
        document.createElement('br'), ...earn(d.earnings),
        d.hasPayout ? (es() ? '✓ Datos de pago registrados.' : '✓ Payment details on file.') : (es() ? 'Falta registrar dónde te depositamos ↓' : 'Add where we pay you ↓'));
      if (d.vip && d.team) {
        // VIP: team link to activate ambassadors + how the team is doing (counts only, no other people's data).
        const box = document.createElement('span'); box.className = 'vd-vipbox';
        const t = d.team; const turl = t.url.replace('https://www.', '');
        const head = document.createElement('b'); head.textContent = '⭐ VIP Ambassador';
        const link = document.createElement('a'); link.href = t.url; link.textContent = turl; link.target = '_blank'; link.rel = 'noopener';
        const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'ln-btn is-ghost'; copy.textContent = es() ? 'Copiar liga de equipo' : 'Copy team link';
        copy.onclick = async () => { try { await navigator.clipboard.writeText(t.url); } catch {} copy.textContent = es() ? '¡Copiada!' : 'Copied!'; push({ event: 'vip_team_link_copy', tif_vip_code: d.code }); };
        box.append(head, document.createElement('br'),
          es() ? 'Liga para activar embajadores: ' : 'Link to activate ambassadors: ', link, document.createElement('br'),
          es() ? `Tu equipo: ${t.ambassadors} embajadores, ${t.selling} con ventas, ${t.tickets} ${t.tickets === 1 ? 'pase' : 'pases'} vendidos. Ganas 5% de cada venta pagada de tu equipo.` : `Your team: ${t.ambassadors} ambassadors, ${t.selling} selling, ${t.tickets} ${t.tickets === 1 ? 'pass' : 'passes'} sold. You earn 5% of every paid sale your team makes.`,
          document.createElement('br'), copy);
        out.append(box);
      }
      payAdd.hidden = Boolean(d.hasPayout);
      payAdd.dataset.email = find.email.value;
      push({ event: 'community_code_lookup', tif_promo_code: d.code });
    } catch { out.textContent = es() ? 'Algo salió mal. Intenta de nuevo.' : 'Something went wrong. Try again.'; }
  });
  // Sellers from before: add bank details once (changes go through the team).
  const payAdd = $('vdPayAdd');
  wirePay(payAdd);
  payAdd.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('vdPayErr'); err.hidden = true;
    const show = (k) => { const m = MSG[k] || MSG.generic; err.textContent = es() ? m[1] : m[0]; err.hidden = false; };
    const bad = payCheck(payAdd); if (bad) return show(bad);
    const btn = payAdd.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const r = await fetch('/api/challenge/payout-info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: payAdd.dataset.email, ...payBody(payAdd) }) });
      const d = await r.json().catch(() => ({}));
      if (!d.ok) { btn.disabled = false; return show(d.error); }
      payAdd.innerHTML = `<p class="vd-official">${es() ? '✓ Listo. Guardamos tus datos de pago.' : '✓ Done. Your payment details are saved.'}</p>`;
      push({ event: 'seller_payout_saved' });
    } catch { btn.disabled = false; show('generic'); }
  });
  // Share kit: one flyer per pillar. Native share with the image where supported; otherwise download + copy text.
  const kitNote = $('vdKitNote');
  document.querySelectorAll('[data-share-flyer]').forEach((btn) => btn.addEventListener('click', async () => {
    const k = btn.dataset.shareFlyer; const card = btn.closest('.vd-flyer'); const img = card.dataset.post;
    const url = `https://www.tuluminnovationfest.com/vende?pillar=${k}&utm_source=share&utm_medium=flyer&utm_campaign=affiliates&utm_content=${k}`;
    const text = es()
      ? 'Hazte afiliado de Tulum Innovation Fest y gana 25% de cada pase que vendas. 9 al 12 de diciembre, Tulum.'
      : 'Join the Tulum Innovation Fest affiliate program and earn 25% of every pass you sell. December 9–12, Tulum.';
    const note = (m) => { kitNote.textContent = m; kitNote.hidden = false; clearTimeout(note.t); note.t = setTimeout(() => { kitNote.hidden = true; }, 6000); };
    push({ event: 'affiliate_flyer_share', tif_pillar: k });
    try {
      const blob = await (await fetch(img)).blob();
      const file = new File([blob], `TIF-affiliates-${k}.jpg`, { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: `${text} ${url}` }); return; }
      if (navigator.share) { await navigator.share({ title: 'Tulum Innovation Fest', text, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = img; a.download = `TIF-affiliates-${k}.jpg`; document.body.append(a); a.click(); a.remove();
    let copied = false; try { await navigator.clipboard.writeText(`${text} ${url}`); copied = true; } catch {}
    note(es() ? (copied ? 'Flyer descargado y texto con link copiado. Pégalo junto a la imagen.' : 'Flyer descargado.') : (copied ? 'Flyer downloaded and text with link copied. Paste it with the image.' : 'Flyer downloaded.'));
  }));
  // "Don't know what to say?" scripts: copy the visible language; add the seller's own link if they just registered.
  document.querySelectorAll('[data-copy-say]').forEach((btn) => btn.addEventListener('click', async () => {
    const span = btn.parentElement.querySelector(`.vd-say-txt [data-tif-${es() ? 'es' : 'en'}]`);
    const mine = ($('vdUrl') && $('vdUrl').value) || '';
    const txt = span.textContent.trim() + (mine ? ` ${mine}` : '');
    let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch {}
    const lbl = btn.innerHTML; btn.textContent = ok ? (es() ? '✓ Copiado' : '✓ Copied') : (es() ? 'Selecciona y copia el texto' : 'Select and copy the text');
    setTimeout(() => { btn.innerHTML = lbl; }, 2200);
    push({ event: 'affiliate_script_copy', tif_pillar: btn.closest('.vd-flyer').dataset.flyer });
  }));
})();
