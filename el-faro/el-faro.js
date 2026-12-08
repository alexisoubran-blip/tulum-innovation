// El Faro: directory filter by theme, reveal on scroll, beam follows the pointer slightly.
(() => {
  const cards = [...document.querySelectorAll('.ef-init')];
  document.querySelectorAll('.ef-chip').forEach((chip) => chip.addEventListener('click', () => {
    const f = chip.dataset.filter;
    document.querySelectorAll('.ef-chip').forEach((c) => c.classList.toggle('is-active', c === chip));
    cards.forEach((c) => { c.hidden = !(f === 'all' || c.dataset.themes.split(' ').includes(f)); });
  }));
  const tabs = [...document.querySelectorAll('.ef-day-tab')];
  const show = (t, focus) => { tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; }); if (focus) t.focus(); };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t));
    t.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) { e.preventDefault(); show(tabs[(i + k + tabs.length) % tabs.length], true); } });
  });
  // During the festival, open on today's tab (Tulum time).
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cancun' }).format(new Date());
  const map = { '2026-12-10': 'jue-10', '2026-12-11': 'vie-11', '2026-12-12': 'sab-12' };
  if (map[today]) { const t = document.getElementById(`ef-tab-${map[today]}`); if (t) show(t); }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.15 });
  document.querySelectorAll('.ef-theme, .ef-purpose-list li, .ef-person, .ef-way, .ef-layers > div').forEach((el, i) => { el.style.setProperty('--d', `${(i % 6) * 70}ms`); io.observe(el); });
})();
