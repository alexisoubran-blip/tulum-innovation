// Ambassador link (/vende/CODE): straight to the purchase page. The code rides on every checkout link
// (landing.js reads ?code=) so the sale is credited, and the buyer becomes an ambassador under this code.
(() => {
  const parts = location.pathname.split('/').filter(Boolean);
  const q = new URLSearchParams(location.search);
  const code = String((parts[0] === 'vende' || parts[0] === 'embajador') && parts[1] ? parts[1] : q.get('code') || '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const push = (o) => { try { (window.dataLayer = window.dataLayer || []).push(o); } catch {} };
  // Without a valid guest code there is no 50% Day Pass discount: show the regular price only.
  const regular = () => {
    document.querySelectorAll('[data-guest]').forEach((el) => el.remove());
    document.querySelectorAll('[data-dp]').forEach((el) => { el.textContent = 'US$78'; });
    document.querySelectorAll('[data-dp-mxn]').forEach((el) => { el.textContent = '≈ $1,450 MXN'; });
  };
  if (!code) { regular(); return; }
  const defaults = { code, utm_source: 'ambassador', utm_medium: 'referral', utm_campaign: 'ambassador', utm_content: code };
  Object.entries(defaults).forEach(([k, v]) => { if (!q.get(k)) q.set(k, v); });
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
  try { sessionStorage.setItem('tif-promo', code); } catch {}
  push({ event: 'ambassador_link_view', tif_promo_code: code });
  fetch(`/api/challenge/speaker?code=${encodeURIComponent(code)}`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((s) => {
      const box = document.querySelector('[data-invite]');
      if (!s.ok) {
        // Unknown or paused code: the page still sells, without crediting anyone.
        try { sessionStorage.removeItem('tif-promo'); } catch {}
        regular();
        ['code', 'utm_content'].forEach((k) => q.delete(k));
        history.replaceState(null, '', `${location.pathname}?${q}`);
        document.querySelectorAll('a[href*="code="]').forEach((a) => { const u = new URL(a.href, location.href); u.searchParams.delete('code'); a.href = u.pathname + u.search; });
        return;
      }
      if (box && s.name) { box.querySelector('[data-ref-name]').textContent = s.name; box.hidden = false; }
      if (s.name) document.querySelectorAll('[data-guest-of]').forEach((el) => { el.textContent = s.name; });
    })
    .catch(() => {});
})();
