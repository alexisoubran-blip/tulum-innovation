// /vendedor — seller dashboard. Login: email → 6-digit code by email → 30-day session (stored on this device only).
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifSellerSession', MAILKEY = 'tifSellerEmail';
  const es = () => (document.documentElement.getAttribute('data-lang') || 'es') === 'es';
  const L = (en, sp) => (es() ? sp : en);
  const push = (o) => { try { (window.dataLayer = window.dataLayer || []).push(o); } catch {} };
  const store = { get() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} } };
  const mxn = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MXN';
  const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.json().catch(() => ({ ok: false, error: 'internal_error' })); };
  const ERR = {
    invalid_email: ['Check your email.', 'Revisa tu correo.'],
    code_not_found: ['We could not find a seller code with that email. Use the email you registered with.', 'No encontramos un código de vendedor con ese correo. Usa el correo con el que te registraste.'],
    wait_code: ['We just sent you a code. Wait a minute before asking for another one.', 'Te acabamos de mandar un código. Espera un minuto antes de pedir otro.'],
    too_many_codes: ['Too many codes requested. Try again in an hour.', 'Pediste demasiados códigos. Intenta de nuevo en una hora.'],
    email_failed: ['We could not send the email. Try again in a moment or write to innovation@likegroup.io.', 'No pudimos mandar el correo. Intenta en un momento o escribe a innovation@likegroup.io.'],
    invalid_login_code: ['That code is not right. Check it and try again.', 'Ese código no es correcto. Revísalo e intenta de nuevo.'],
    login_mismatch: ['That email and code don’t match. Check both: the code is the end of your link (e.g. PICALE651).', 'Ese correo y ese código no coinciden. Revisa los dos: el código es el final de tu link (por ejemplo PICALE651).'],
    invalid_seller_code: ['Write your seller code.', 'Escribe tu código de vendedor.'],
    too_many_attempts: ['Too many tries. Wait an hour or ask for access by email.', 'Demasiados intentos. Espera una hora o pide acceso por correo.'],
    verify_email_required: ['Confirm your email first to add payment details.', 'Primero confirma tu correo para agregar tus datos de pago.'],
    login_code_expired: ['That code expired or was already used. Ask for a new one.', 'Ese código venció o ya se usó. Pide uno nuevo.'],
    invalid_holder: ['Write the account holder’s name.', 'Escribe el nombre del titular de la cuenta.'],
    invalid_clabe: ['That CLABE isn’t valid. It has 18 digits; check it in your bank app.', 'Esa CLABE no es válida. Son 18 dígitos; revísala en la app de tu banco.'],
    invalid_abroad: ['Tell us how to pay you (at least 8 characters).', 'Dinos cómo pagarte (mínimo 8 caracteres).'],
    payout_exists: ['Your payment details are already saved. To change them, write to the team.', 'Tus datos de pago ya están guardados. Para cambiarlos, escríbele al equipo.'],
  };
  const err = (form, code) => { const m = ERR[code] || ['Something went wrong. Try again.', 'Algo salió mal. Intenta de nuevo.']; form.querySelector('.vs-err').textContent = L(m[0], m[1]); };
  const show = (id) => ['vsLogin', 'vsEmail', 'vsCode', 'vsDash'].forEach((k) => { $(k).hidden = k !== id; });
  const mailStore = { get() { try { return localStorage.getItem(MAILKEY) || ''; } catch { return ''; } }, set(v) { try { v ? localStorage.setItem(MAILKEY, v) : localStorage.removeItem(MAILKEY); } catch {} } };
  let email = '';

  const fEmail = $('vsEmail'), fCode = $('vsCode'), fLogin = $('vsLogin');
  fLogin.sellerCode.addEventListener('input', () => { fLogin.sellerCode.value = fLogin.sellerCode.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  fLogin.addEventListener('submit', async (e) => {
    e.preventDefault(); const btn = fLogin.querySelector('button[type=submit]'); fLogin.querySelector('.vs-err').textContent = '';
    const mail = fLogin.email.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return err(fLogin, 'invalid_email');
    if (fLogin.sellerCode.value.length < 3) return err(fLogin, 'invalid_seller_code');
    btn.disabled = true;
    try {
      const d = await post('/api/challenge/login', { step: 'code', email: mail, sellerCode: fLogin.sellerCode.value });
      if (!d.ok) return err(fLogin, d.error);
      store.set(d.token); mailStore.set(mail); push({ event: 'seller_login', method: 'code' }); load();
    } catch { err(fLogin, 'x'); } finally { btn.disabled = false; }
  });
  $('vsForgot').addEventListener('click', () => { if (fLogin.email.value) fEmail.email.value = fLogin.email.value; show('vsEmail'); fEmail.email.focus(); });
  document.querySelectorAll('[data-back]').forEach((x) => x.addEventListener('click', () => show('vsLogin')));
  async function sendCode(btn) {
    if (btn) btn.disabled = true;
    try {
      const d = await post('/api/challenge/login', { step: 'request', email, lang: es() ? 'es' : 'en' });
      if (!d.ok) { err(!$('vsDash').hidden ? $('vsPayGate') : $('vsCode').hidden ? fEmail : fCode, d.error); return false; }
      $('vsMail').textContent = email; show('vsCode'); fCode.querySelector('.vs-err').textContent = ''; fCode.code.value = ''; fCode.code.focus();
      push({ event: 'seller_login_code_sent' });
      return true;
    } catch { err(fEmail, 'x'); return false; } finally { if (btn) btn.disabled = false; }
  }
  fEmail.addEventListener('submit', (e) => { e.preventDefault(); fEmail.querySelector('.vs-err').textContent = ''; email = fEmail.email.value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err(fEmail, 'invalid_email'); sendCode(fEmail.querySelector('button')); });
  fCode.code.addEventListener('input', () => { fCode.code.value = fCode.code.value.replace(/\D/g, '').slice(0, 6); if (fCode.code.value.length === 6) fCode.requestSubmit(); });
  fCode.addEventListener('submit', async (e) => {
    e.preventDefault(); const btn = fCode.querySelector('button[type=submit]'); btn.disabled = true; fCode.querySelector('.vs-err').textContent = '';
    try {
      const d = await post('/api/challenge/login', { step: 'verify', email, code: fCode.code.value });
      if (!d.ok) return err(fCode, d.error);
      store.set(d.token); mailStore.set(email); push({ event: 'seller_login', method: 'email' }); load();
    } catch { err(fCode, 'x'); } finally { btn.disabled = false; }
  });
  $('vsResend').addEventListener('click', (e) => sendCode(e.currentTarget));
  $('vsOut').addEventListener('click', () => { store.set(''); show('vsLogin'); });

  async function load() {
    const token = store.get();
    if (!token) return show('vsLogin');
    let d;
    try { d = await post('/api/challenge/my-code', { token }); } catch { return show('vsLogin'); }
    if (!d.ok) { store.set(''); if (d.error === 'code_not_found') err(fLogin, 'code_not_found'); return show('vsLogin'); }
    $('vsHello').textContent = L('Hi', 'Hola') + (d.name ? `, ${d.name.split(' ')[0]}` : '');
    $('vsCodeTxt').textContent = d.code;
    $('kOrders').textContent = d.orders || 0; $('kTickets').textContent = d.tickets || 0; $('kBuyers').textContent = d.buyers || 0;
    const e = d.earnings || {};
    $('kPct').textContent = e.pct != null ? `${e.pct}%` : '—';
    $('mEarned').textContent = mxn(e.earnedMxn); $('mPaid').textContent = mxn(e.paidMxn); $('mPending').textContent = mxn(e.pendingMxn);
    $('mNetRow').hidden = !(e.networkMxn > 0); $('mNet').textContent = mxn(e.networkMxn);
    $('mPays').innerHTML = '';
    (e.payouts || []).forEach((p) => { const li = document.createElement('li'); li.textContent = `${new Date(p.at).toLocaleDateString(es() ? 'es-MX' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })} · ${L('paid', 'pagado')} ${mxn(p.amountMxn)}`; $('mPays').append(li); });
    if (d.team) { $('vsTeam').hidden = false; $('vsTeamTxt').textContent = L(`${d.team.ambassadors} ambassadors, ${d.team.selling} selling, ${d.team.tickets} passes sold. You earn 5% of every paid sale your team makes.`, `${d.team.ambassadors} embajadores, ${d.team.selling} con ventas, ${d.team.tickets} pases vendidos. Ganas 5% de cada venta pagada de tu equipo.`); }
    $('vsUrl').value = d.url;
    $('vsPayOk').hidden = !d.hasPayout; $('vsPay').hidden = Boolean(d.hasPayout) || !d.verified; $('vsPayGate').hidden = Boolean(d.hasPayout) || Boolean(d.verified);
    show('vsDash');
  }
  $('vsCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('vsUrl').value); } catch { $('vsUrl').select(); document.execCommand('copy'); } $('vsCopy').textContent = L('Copied!', '¡Copiado!'); });

  const fPay = $('vsPay');
  fPay.isAbroad.addEventListener('change', () => { fPay.querySelector('.vs-abroad').hidden = !fPay.isAbroad.checked; fPay.querySelector('.vs-mx').hidden = fPay.isAbroad.checked; });
  fPay.addEventListener('submit', async (e) => {
    e.preventDefault(); const btn = fPay.querySelector('button'); btn.disabled = true; fPay.querySelector('.vs-err').textContent = '';
    const abroad = fPay.isAbroad.checked;
    try {
      const d = await post('/api/challenge/payout-info', { token: store.get(), holder: fPay.holder.value, clabe: abroad ? '' : fPay.clabe.value, abroad: abroad ? fPay.abroad.value : '' });
      if (!d.ok) return err(fPay, d.error);
      fPay.hidden = true; $('vsPayOk').hidden = false; push({ event: 'seller_payout_saved' });
    } catch { err(fPay, 'x'); } finally { btn.disabled = false; }
  });

  $('vsVerify').addEventListener('click', (e) => { email = mailStore.get(); if (!email) { store.set(''); return show('vsLogin'); } sendCode(e.currentTarget); });
  // Prefill from the old seller link (/vende/CODE now lands here) or ?email=&code=.
  const qs = new URLSearchParams(location.search);
  const parts = location.pathname.split('/').filter(Boolean);
  const preCode = ((parts[0] === 'vende' || parts[0] === 'embajador') && parts[1] ? parts[1] : qs.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  if (preCode) fLogin.sellerCode.value = preCode;
  if (qs.get('email')) { fLogin.email.value = qs.get('email'); fEmail.email.value = qs.get('email'); }
  load();
})();
