// /admin/briefs — answers sent from the private partner pages (e.g. /partners/la-fortaleza-del-tigre). Admin token only.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'tifAdminToken';
  const tok = { get() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch {} } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SECTIONS = [
    ['Tú y el proyecto', { origin: 'Historia: por qué esta tierra y por qué ahora', offer: 'Qué compra alguien hoy', stage: 'Etapa del proyecto', milestones: 'Hitos de los próximos 12 meses', member: 'Miembro ideal', regen: '"Regenerativo" en la práctica', misread: 'Lo que la gente malentiende' }],
    ['Charla', { talk_idea: 'La idea que el público debe recordar', talk_topics: 'Temas', talk_format: 'Formato', talk_lang: 'Idioma', talk_story: 'Historia personal para el escenario', talk_with: 'Con quién compartir escenario / conocer' }],
    ['Whale Tank', { wt_goal: 'Qué quiere llevarse', wt_mentor: 'Áreas de mentoría', wt_decision: 'Decisión más grande (6 meses)', wt_room: 'Inversionista o mentor ideal', wt_qa: 'Preguntas del panel' }],
    ['Marca en TIF', { brand_words: 'Tres palabras', brand_assets: 'Logo y archivos', brand_space: 'Qué quiere tener en el festival', brand_bring: 'Qué traería físico' }],
    ['Logística y contacto', { who_name: 'Nombre', who_role: 'Rol', who_email: 'Correo', who_whatsapp: 'WhatsApp', who_team: 'Quién viene y qué días', who_more: 'Algo más', lang: 'Idioma de la página' }],
  ];
  async function api(body) {
    const r = await fetch('/api/blokko/admin', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok.get() }, body: JSON.stringify(body) });
    if (r.status === 401) { tok.set(''); show('Clave incorrecta.'); throw new Error('401'); }
    return r.json();
  }
  function show(err = '') { $('app').hidden = true; $('login').hidden = false; $('loginErr').textContent = err; }
  async function load() {
    const j = await api({ action: 'partner-briefs' }).catch(() => null);
    if (!j) return;
    if (!j.ok) { show(j.error === 'read_only' ? 'Tu clave es de solo lectura.' : 'No se pudo cargar.'); return; }
    $('login').hidden = true; $('app').hidden = false;
    $('list').innerHTML = j.briefs.map((br, i) => {
      const a = br.answers || {}; const seen = new Set();
      const secs = SECTIONS.map(([title, map]) => {
        const rows = Object.entries(map).filter(([k]) => a[k]).map(([k, label]) => { seen.add(k); return `<div class="qa"><dt>${esc(label)}</dt><dd>${esc(a[k])}</dd></div>`; }).join('');
        return rows ? `<div class="sec"><h3>${esc(title)}</h3><dl>${rows}</dl></div>` : '';
      }).join('');
      const extra = Object.entries(a).filter(([k]) => !seen.has(k)).map(([k, v]) => `<div class="qa"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
      const when = new Date(br.createdAt).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
      return `<details class="brief" ${i === 0 ? 'open' : ''}><summary><b>${esc(br.page)}</b><span>${when} · ${Object.keys(a).length} respuestas</span></summary>${secs}${extra ? `<div class="sec"><h3>Otros</h3><dl>${extra}</dl></div>` : ''}<div class="actions"><button class="btn" type="button" data-copy="${i}">Copiar como texto</button></div></details>`;
    }).join('') || '<p class="empty">Todavía no llega ningún brief.</p>';
    $('list').onclick = (e) => {
      const b = e.target.closest('[data-copy]'); if (!b) return;
      const br = j.briefs[Number(b.dataset.copy)]; const a = br.answers || {};
      const txt = [`${br.page} · ${new Date(br.createdAt).toLocaleString('es-MX')}`, ...SECTIONS.flatMap(([t, map]) => { const r = Object.entries(map).filter(([k]) => a[k]).map(([k, l]) => `${l}:\n${a[k]}`); return r.length ? ['', `== ${t} ==`, ...r] : []; })].join('\n');
      navigator.clipboard?.writeText(txt).catch(() => {}); b.textContent = 'Copiado ✓'; setTimeout(() => { b.textContent = 'Copiar como texto'; }, 1300);
    };
  }
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); tok.set($('key').value.trim()); load(); });
  $('refresh').addEventListener('click', load);
  $('logout').addEventListener('click', () => { tok.set(''); show(); });
  tok.get() ? load() : show();
})();
