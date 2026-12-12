// /vota/jurado-k7m2q9 — private Whale Tank jury vote: name from the list → pick exactly 5 → vote.
(() => {
  const $ = (id) => document.getElementById(id);
  const es = () => (document.documentElement.getAttribute('data-lang') || 'es') === 'es';
  const T = (e, s) => (es() ? s : e);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'tifWhaleJuryVote2';
  const mem = { get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} } };
  const ERR = {
    invalid_name: ['Write your name.', 'Escribe tu nombre.'],
    invalid_email: ['Check your email (temporary emails are not accepted).', 'Revisa tu correo (no se aceptan correos temporales).'],
    invalid_phone: ['Check your WhatsApp number.', 'Revisa tu número de WhatsApp.'],
    already_voted: ['This name already voted. One vote per person — if this is a mistake, tell the Whale Tank team.', 'Este nombre ya votó. Un voto por persona: si es un error, avísale al equipo de Whale Tank.'],
    not_on_list: ['Choose your name from the list.', 'Elige tu nombre de la lista.'],
    vote_closed: ['Voting is closed.', 'La votación ya cerró.'],
    too_many: ['Too many votes from this connection. Try again in a while.', 'Demasiados votos desde esta conexión. Intenta en un rato.'],
  };
  const errText = (code) => (ERR[code] ? T(...ERR[code]) : T('Something went wrong. Try again.', 'Algo salió mal. Intenta de nuevo.'));

  let ballot = null, voter = null, picks = [], closesAt = null;
  const NEED = 5;

  // ── Countdown and live numbers ───────────────────────────────────────────────────────────────
  function tick() {
    if (!closesAt) return;
    const ms = closesAt - Date.now();
    if (ms <= 0) { $('vtClock').textContent = T('Closed', 'Cerrada'); return; }
    const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
    $('vtClock').textContent = d ? `${d}d ${h}h ${m}m` : `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }
  setInterval(tick, 1000);

  async function loadResults() {
    const r = await fetch('/api/whale-tank/jury').then((x) => x.json()).catch(() => null);
    if (!r?.ok) return;
    closesAt = Date.parse(r.closesAt); tick();
    const n = r.jury.filter((j) => j.voted).length;
    $('vtVoters').textContent = `${n} / ${r.jury.length}`;
    if (!r.open) showClosed();
  }

  // ── Ballot ───────────────────────────────────────────────────────────────────────────────────
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function drawGrid() {
    $('vtGrid').innerHTML = ballot.startups.map((s) => `
      <div class="vt-st" role="button" tabindex="0" aria-pressed="${picks.includes(s.slug)}" data-slug="${esc(s.slug)}">
        <span class="vt-tick" aria-hidden="true">✓</span>
        <div class="vt-logo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy" decoding="async">` : `<span class="vt-mono">${esc(s.name)}</span>`}</div>
        <div class="vt-body"><b>${esc(s.name)}</b>${s.founder ? `<small>${esc(s.founder)}</small>` : ''}${s.website ? `<a class="vt-web" href="${esc(s.website)}" target="_blank" rel="noopener noreferrer">${T('Visit website ↗', 'Ver su web ↗')}</a>` : ''}${s.onepager ? `<a class="vt-web vt-one" href="/whale-tank/${encodeURIComponent(s.slug)}" target="_blank" rel="noopener">${T('One page ↗', 'Ver su one page ↗')}</a>` : ''}</div>
      </div>`).join('');
  }
  function drawCount() {
    const n = picks.length, left = NEED - n;
    document.querySelectorAll('#vtDots i').forEach((d, i) => d.classList.toggle('on', i < n));
    $('vtCount').innerHTML = left > 0
      ? T(`<b>${n} of 5</b> · ${left} to go to complete your vote`, `<b>${n} de 5</b> · te ${left === 1 ? 'falta 1' : `faltan ${left}`} para completar tu voto`)
      : T('<b>5 of 5</b> · ready! Send your vote', '<b>5 de 5</b> · ¡listo! Envía tu voto');
    $('vtVote').disabled = n !== NEED;
    document.querySelectorAll('.vt-st').forEach((el) => el.setAttribute('aria-pressed', String(picks.includes(el.dataset.slug))));
  }
  function toggle(slug) {
    if (picks.includes(slug)) picks = picks.filter((p) => p !== slug);
    else if (picks.length >= NEED) { flash(T('You already picked 5. Remove one to change it.', 'Ya elegiste 5. Quita una para cambiarla.')); return; }
    else picks.push(slug);
    drawCount();
  }
  let flashT;
  function flash(msg) { const c = $('vtCount'); const prev = c.innerHTML; c.innerHTML = `<b>${esc(msg)}</b>`; clearTimeout(flashT); flashT = setTimeout(drawCount, 1800); }
  $('vtGrid').addEventListener('click', (e) => { if (e.target.closest('.vt-web')) return; const c = e.target.closest('.vt-st'); if (c) toggle(c.dataset.slug); });
  $('vtGrid').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('vt-st')) { e.preventDefault(); toggle(e.target.dataset.slug); } });

  // ── Step 1: details ──────────────────────────────────────────────────────────────────────────
  const form = $('vtData');
  function phoneOf() {
    const opt = form.cc.selectedOptions[0];
    const n = String(form.phone.value).replace(/\D/g, '');
    if (!opt || !opt.dataset.cc) return n.length >= 8 && n.length <= 16 ? n : null; // "Other": full international number
    const min = Number(opt.dataset.min), max = Number(opt.dataset.max);
    return n.length >= min && n.length <= max ? opt.dataset.cc.replace('+', '') + n : null;
  }
  function err(msg) { $('vtErr').hidden = !msg; $('vtErr').textContent = msg || ''; }
  form.addEventListener('submit', (e) => {
    e.preventDefault(); err('');
    const name = form.name.value, email = form.email.value.trim(), phone = phoneOf();
    if (!name) return err(errText('not_on_list'));
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return err(errText('invalid_email'));
    if (!phone) return err(errText('invalid_phone'));
    voter = { name, email, phone, website_hp: form.website_hp.value };
    form.hidden = true; $('vtReady').hidden = false;
    $('vtWho').textContent = `${name} · ${email}`;
    $('pick').hidden = false; $('vtBar').classList.add('on'); drawCount();
    $('pick').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('vtEdit').addEventListener('click', () => { form.hidden = false; $('vtReady').hidden = true; form.name.focus(); });

  // ── Step 2: vote ─────────────────────────────────────────────────────────────────────────────
  $('vtVote').addEventListener('click', async () => {
    if (picks.length !== NEED) return flash(T(`Pick ${NEED - picks.length} more.`, `Te faltan ${NEED - picks.length}.`));
    if (!voter) { $('main').scrollIntoView({ behavior: 'smooth' }); return; }
    const btn = $('vtVote'); btn.disabled = true; const label = btn.innerHTML; btn.textContent = T('Sending…', 'Enviando…');
    const r = await fetch('/api/whale-tank/jury', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...voter, picks, lang: es() ? 'es' : 'en' }) }).then((x) => x.json()).catch(() => null);
    btn.innerHTML = label; btn.disabled = false;
    if (!r?.ok) {
      if (r?.error === 'need_five') return flash(T(`Pick ${r.missing} more.`, `Te faltan ${r.missing}.`));
      if (['not_on_list', 'invalid_email', 'invalid_phone', 'already_voted'].includes(r?.error)) { form.hidden = false; $('vtReady').hidden = true; err(errText(r.error)); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      return flash(errText(r?.error));
    }
    mem.set({ picks: r.picks, at: Date.now() });
    showDone(r.picks);
    loadResults();
  });

  function showDone(names) {
    form.hidden = true; $('vtReady').hidden = true; $('vtDone').hidden = false;
    $('pick').hidden = true; $('vtBar').classList.remove('on');
    $('vtMine').innerHTML = names.map((n) => `<li>${esc(n)}</li>`).join('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function showClosed() {
    form.hidden = true; $('vtReady').hidden = true; $('pick').hidden = true; $('vtBar').classList.remove('on');
    if ($('vtDone').hidden) $('vtClosed').hidden = false;
  }

  async function init() {
    const b = await fetch('/api/whale-tank/jury').then((x) => x.json()).catch(() => null);
    if (b?.ok) {
      const sel = $('vtName'), grp = (role, en, esL) => `<optgroup label="${T(en, esL)}">${b.jury.filter((j) => j.role === role).map((j) => `<option value="${esc(j.name)}"${j.voted ? ' disabled' : ''}>${esc(j.name)}${j.voted ? T(' · voted', ' · ya votó') : ''}</option>`).join('')}</optgroup>`;
      sel.innerHTML = `<option value="">${T('Choose your name', 'Elige tu nombre')}</option>` + grp('investor', 'Investors', 'Inversionistas') + grp('mentor', 'Mentors', 'Mentores');
    }
    if (b?.ok) { ballot = { ...b, startups: shuffle(b.startups.slice()) }; closesAt = Date.parse(b.closesAt); drawGrid(); drawCount(); tick(); if (!b.open) showClosed(); }
    const prev = mem.get(); if (prev?.picks?.length) showDone(prev.picks);
    loadResults();
    setInterval(loadResults, 30000);
    new MutationObserver(() => { if (ballot) { drawGrid(); drawCount(); } loadResults(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang'] });
  }
  init();
})();
