// Post-fest home: reveal animations, film timecode, reel modal (Instagram embed), TIF 2027 list form.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const es = () => (document.documentElement.getAttribute('data-lang') || document.documentElement.lang || 'es').startsWith('es');
  const push = (o) => { try { (window.dataLayer = window.dataLayer || []).push(o); } catch {} };

  // Reveal on scroll
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es_) => es_.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }) : null;
  $$('.pf-rv').forEach((el) => (io ? io.observe(el) : el.classList.add('in')));

  // Film timecode ticking (decorative)
  const tc = $('#pfTc'); let f = 0;
  if (tc && !matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => { f++; const s = Math.floor(f / 24), p = (n) => String(n).padStart(2, '0'); tc.textContent = `00:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(f % 24)}`; }, 1000 / 24);

  // Reel modal
  const modal = $('#pfModal'), box = modal && $('.box', modal), ig = $('#pfIg');
  const open = (id) => {
    box.innerHTML = `<iframe src="https://www.instagram.com/reel/${id}/embed/" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" title="Instagram reel"></iframe>`;
    ig.href = `https://www.instagram.com/reel/${id}/`;
    modal.classList.add('on'); modal.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    push({ event: 'recap_reel_open', reel: id });
  };
  const close = () => { modal.classList.remove('on'); modal.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; setTimeout(() => (box.innerHTML = ''), 350); };
  $$('[data-reel]').forEach((b) => b.addEventListener('click', () => open(b.dataset.reel)));
  modal?.addEventListener('click', (e) => { if (e.target === modal || e.target.classList.contains('x')) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal?.classList.contains('on')) close(); });

  // Subtle tilt on reels (pointer devices only)
  if (matchMedia('(hover: hover)').matches) $$('.pf-reel').forEach((c) => {
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; c.style.transform = `translateY(-6px) rotateX(${-y * 6}deg) rotateY(${x * 8}deg)`; });
    c.addEventListener('pointerleave', () => (c.style.transform = ''));
  });

  // TIF 2027 form
  const form = $('#pfForm'), tog = $('#pfTog'), f_ = $('#pfF'), err = $('#pfErr');
  if (!form) return;
  const setKind = (k) => {
    form.dataset.k = k; tog.dataset.k = k;
    $$('button', tog).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    $$('.pf-pitch, .pf-buy', form).forEach((p) => (p.hidden = p.dataset.p !== k));
  };
  $$('button', tog).forEach((b) => b.addEventListener('click', () => setKind(b.dataset.k)));
  if (location.hash === '#sponsor') setKind('sponsor');
  const msg = { invalid_name: ['Escribe tu nombre.', 'Please enter your name.'], invalid_email: ['Revisa tu correo.', 'Please check your email.'], invalid_phone: ['Revisa tu WhatsApp (con lada).', 'Please check your WhatsApp number.'], x: ['No se pudo enviar. Intenta de nuevo.', "Couldn't send. Please try again."] };
  const t = (k) => (msg[k] || msg.x)[es() ? 0 : 1];
  f_.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const d = Object.fromEntries(new FormData(f_));
    const body = { kind: form.dataset.k, name: d.name, email: d.email, phone: d.phone, company: d.company, note: d.note, attended: !!f_.attended.checked, website_hp: d.website_hp, lang: es() ? 'es' : 'en', source: 'home-postfest' };
    if (String(body.name || '').trim().length < 2) return (err.textContent = t('invalid_name'));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(body.email || '').trim())) return (err.textContent = t('invalid_email'));
    const btn = $('.pf-send', f_); btn.disabled = true;
    try {
      const r = await fetch('/api/tif2027/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) { err.textContent = t(j.error); btn.disabled = false; return; }
      form.classList.add('done');
      push({ event: 'tif2027_waitlist', kind: body.kind });
    } catch { err.textContent = t('x'); btn.disabled = false; }
  });
})();
