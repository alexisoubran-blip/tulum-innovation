// Speaker invitation (/s/CODE): the speaker's code goes into the checkout links with UTMs.
// Only the speaker code is in the URL — never buyer data.
(() => {
  const $ = (id) => document.getElementById(id);
  const code = (location.pathname.split('/').filter(Boolean)[1] || new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const push = (o) => { try { (window.dataLayer = window.dataLayer || []).push(o); } catch {} };
  const fail = () => { $('scInvite').hidden = true; $('scInvalid').hidden = false; };
  if (!code) return fail();

  // Keep incoming UTMs (e.g. a collab post) and default to the challenge ones.
  const inQ = new URLSearchParams(location.search);
  const utm = { utm_source: 'speaker', utm_medium: 'referral', utm_campaign: 'speaker-challenge', utm_content: code };
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'].forEach((k) => { if (inQ.get(k)) utm[k] = inQ.get(k); });
  try { sessionStorage.setItem('tif-promo', code); } catch {}
  const link = (pass) => `/checkout?${new URLSearchParams({ pass, detail: '0', code, ...utm, ref: `s-${code}` })}`;

  fetch(`/api/challenge/speaker?code=${encodeURIComponent(code)}`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((s) => {
      if (!s.ok) return fail();
      // Ambassador codes go straight to the purchase page (buy → become an ambassador under this code).
      if (s.community) { location.replace(`/vende/${code}${location.search}`); return; }
      document.title = `${s.name} · Tulum Innovation Fest 2026`;
      $('scName').textContent = s.name;
      if (s.community) $('scKicker').innerHTML = '<span data-tif-en>Personal invitation · TIF 2026</span><span data-tif-es>Invitación personal · TIF 2026</span>';
      $('scOrg').textContent = s.organization || '';
      if (s.session) { $('scSession').hidden = false; $('scSession').textContent = s.session; }
      $('scCode').textContent = s.code;
      $('scOff').textContent = `−${s.percentOff}%`;
      // Codes differ in % and in which passes they cover (e.g. a 50% campaign code only for General Access).
      const covers = (id) => !s.appliesTo?.length || s.appliesTo.includes(id);
      const pct = s.percentOff;
      $('scBuy').innerHTML = `<span data-tif-en>Get General Access with ${pct}% off</span><span data-tif-es>Compra General Access con ${pct}%</span>`;
      if (!covers('executive-pass')) $('scBuyExec').hidden = true;
      const fine = document.querySelector('.sc-fine');
      if (fine && !covers('executive-pass')) fine.innerHTML = '<span data-tif-en>The discount is already applied at checkout. Valid on the General Access pass.</span><span data-tif-es>El descuento ya va aplicado en el checkout. Válido en el pase General Access.</span>';
      if (s.campaign) { $('scKicker').innerHTML = `<span data-tif-en>Special access · ${pct}% off · TIF 2026</span><span data-tif-es>Acceso especial · ${pct}% de descuento · TIF 2026</span>`; $('scName').textContent = 'Tulum Innovation Fest 2026'; $('scOrg').textContent = s.name; const le = document.querySelector('.sc-lede'); if (le) le.innerHTML = '<span data-tif-en>Four days with founders, C-levels, investors and creators. December 9–12, Arena · Tulum.</span><span data-tif-es>Cuatro días con founders, C-levels, inversionistas y creadores. Del 9 al 12 de diciembre, Arena · Tulum.</span>'; }
      $('scInitials').textContent = s.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      if (s.photo) { const img = new Image(); img.src = s.photo; img.alt = s.name; img.decoding = 'async'; $('scPhoto').appendChild(img); }
      $('scBuy').href = link('general-access');
      $('scBuyExec').href = link('executive-pass');
      $('scMezcal').href = link('innovation-mezcal');
      $('scMezcalBox').href = link('innovation-mezcal-box');
      $('scCommunity').href = link('community-access');
      $('scInvite').setAttribute('aria-busy', 'false');
      // Retargeting: visitors of a speaker page (GTM → Meta ViewContent / Google remarketing).
      push({ event: 'speaker_landing_view', tif_promo_code: s.code, tif_speaker: s.name, tif_content_ids: ['general-access', 'executive-pass'] });
    })
    .catch(fail);
  const ids = { scBuy: 'general-access', scBuyExec: 'executive-pass', scMezcal: 'innovation-mezcal', scMezcalBox: 'innovation-mezcal-box', scCommunity: 'community-access' };
  Object.entries(ids).forEach(([id, pid]) => $(id)?.addEventListener('click', () => push({ event: 'speaker_landing_click', tif_promo_code: code, tif_product_id: pid })));
})();
