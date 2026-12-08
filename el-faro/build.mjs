// El Faro: renders the program and the local initiatives directory from el-faro/initiatives.json into dist/el-faro/index.html.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bi = (en, es) => `<span data-tif-en>${esc(en)}</span><span data-tif-es>${esc(es)}</span>`;
const THEMES = {
  ecology: ['Ecological regeneration', 'Regeneración ecológica'], refi: ['ReFi & new economies', 'ReFi y nuevas economías'],
  built: ['Built environment', 'Entorno construido'], tech: ['Regenerative technology', 'Tecnología regenerativa'],
  tourism: ['Tourism & territory', 'Turismo y territorio'], community: ['Community & governance', 'Comunidad y gobernanza'],
};
export async function buildElFaro() {
  const { initiatives } = JSON.parse(await readFile('el-faro/initiatives.json', 'utf8'));
  const cards = initiatives.map((it) => {
    assert.ok(it.name && it.description?.en && it.description?.es, `El Faro initiative needs name + en/es description: ${it.name}`);
    assert.ok(Array.isArray(it.themes) && it.themes.length && it.themes.every((t) => THEMES[t]), `El Faro initiative ${it.name}: unknown theme`);
    const tags = it.themes.map((t) => `<li>${bi(...THEMES[t])}</li>`).join('');
    const media = it.image ? `<img src="${esc(it.image)}" alt="${esc(it.name)}" loading="lazy" decoding="async">` : `<span aria-hidden="true">${esc(it.name.slice(0, 1))}</span>`;
    const link = it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">${bi('Visit', 'Visitar')} ↗</a>` : '';
    return `<article class="ef-init" data-themes="${it.themes.join(' ')}"><div class="ef-init-media">${media}</div><div><h3>${esc(it.name)}</h3>${it.location ? `<p class="ef-init-loc">${esc(it.location)}</p>` : ''}<p>${bi(it.description.en, it.description.es)}</p><ul>${tags}</ul>${link}</div></article>`;
  }).join('');
  const invite = `<a class="ef-init ef-init-invite" data-themes="ecology refi built tech tourism community" href="mailto:innovation@likegroup.io?subject=El%20Faro%20%E2%80%94%20Local%20initiative"><span class="ef-init-plus">+</span><div><h3>${bi(initiatives.length ? 'Add your initiative' : 'The first initiatives are being confirmed', initiatives.length ? 'Suma tu iniciativa' : 'Estamos confirmando las primeras iniciativas')}</h3><p>${bi('Working on regeneration in Tulum or the region? Share your project to be considered for the directory.', '¿Trabajas por la regeneración en Tulum o la región? Comparte tu proyecto para que lo consideremos en el directorio.')}</p><b>${bi('Share an initiative →', 'Compartir iniciativa →')}</b></div></a>`;
  // The directory section is shown only once there are confirmed initiatives (marker present in the page).
  const file = 'dist/el-faro/index.html';
  let html = await readFile(file, 'utf8');
  html = html.replace('<!--PROGRAM-->', await renderProgram());
  if (!html.includes('<!--INITIATIVES-->')) console.log('El Faro: directory hidden until initiatives are confirmed.');
  else { html = html.replace('<!--INITIATIVES-->', cards + invite); console.log(`El Faro: ${initiatives.length} confirmed initiatives in the directory.`); }
  await writeFile(file, html);
}

// El Faro program (el-faro/program.json): day tabs + a session list per day; Arena Stage sessions of the pillar are tagged.
async function renderProgram() {
  const { days } = JSON.parse(await readFile('el-faro/program.json', 'utf8'));
  const both = (o, what) => { assert.ok(o?.es && o?.en, `El Faro program: ${what} needs es + en`); return bi(o.en, o.es); };
  const stage = { faro: ['El Faro', 'El Faro'], arena: ['Arena Stage', 'Arena Stage'] };
  const tabs = days.map((d, i) => `<button type="button" role="tab" class="ef-day-tab" id="ef-tab-${d.id}" aria-controls="ef-day-${d.id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${both(d.short, d.id)}</button>`).join('');
  const panels = days.map((d, i) => {
    const rows = d.sessions.map((s) => {
      assert.ok(s.time && stage[s.stage], `El Faro program ${d.id}: session needs time + stage (faro|arena)`);
      return `<li class="ef-slot is-${s.stage}"><time>${esc(s.time)}</time><div><span class="ef-stage">${bi(...stage[s.stage])}</span><h3>${both(s.title, `${d.id} ${s.time} title`)}</h3>${s.people ? `<p class="ef-slot-people">${both(s.people, 'people')}</p>` : ''}${s.desc ? `<p>${both(s.desc, 'desc')}</p>` : ''}</div></li>`;
    }).join('');
    return `<div class="ef-day" role="tabpanel" id="ef-day-${d.id}" aria-labelledby="ef-tab-${d.id}"${i ? ' hidden' : ''}><h3 class="ef-day-label">${both(d.label, d.id)}</h3><ol class="ef-slots">${rows}</ol></div>`;
  }).join('');
  console.log(`El Faro: program with ${days.reduce((n, d) => n + d.sessions.length, 0)} sessions.`);
  return `<div class="ef-day-tabs" role="tablist">${tabs}</div>${panels}`;
}
