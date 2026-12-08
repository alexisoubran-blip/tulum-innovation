// Program: renders the full festival agenda (program/agenda.json) into dist/program/index.html at <!--AGENDA-->.
// One panel per day; every session carries its track, venue and access so the page can filter without a server.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bi = (o) => (o.es === o.en ? esc(o.es) : `<span data-tif-en>${esc(o.en)}</span><span data-tif-es>${esc(o.es)}</span>`);
const TRACKS = {
  arena: { es: 'Arena Stage', en: 'Arena Stage' }, faro: { es: 'El Faro', en: 'El Faro' }, wt: { es: 'Whale Tank', en: 'Whale Tank' },
  wellness: { es: 'Wellness', en: 'Wellness' }, general: { es: 'Festival', en: 'Festival' }, night: { es: 'Noche', en: 'Night' },
};
const ACCESS = {
  open: null,
  observers: { es: 'Whale Tank · público como oyente', en: 'Whale Tank · public may observe' },
  wt: { es: 'Solo miembros Whale Tank', en: 'Whale Tank members only' },
  gala: { es: 'Con invitación o pase de Gala', en: 'Invitation or Gala pass' },
  rsvp: { es: 'RSVP obligatorio', en: 'RSVP required' },
  capacity: { es: 'Según aforo de cada sede', en: 'Subject to venue capacity' },
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function buildProgram() {
  const { days, items } = JSON.parse(await readFile('program/agenda.json', 'utf8'));
  const dayIds = new Set(days.map((d) => d.id));
  for (const it of items) {
    assert.ok(dayIds.has(it.day), `Program: unknown day ${it.day}`);
    assert.ok(TRACKS[it.track] && it.access in ACCESS, `Program: bad track/access on ${it.title?.es}`);
    assert.ok(HHMM.test(it.start) && (!it.end || HHMM.test(it.end)), `Program: bad time on ${it.title?.es}`);
    assert.ok(it.title?.es && it.title?.en && it.venue?.es && it.venue?.en, `Program: title/venue need es+en (${it.title?.es})`);
  }
  const row = (it) => {
    const time = it.label ? bi(it.label) : esc(it.end ? `${it.start}–${it.end}` : it.start);
    const access = ACCESS[it.access];
    return `<li class="pa-item is-${it.track}${it.featured ? ' is-featured' : ''}" data-track="${it.track}" data-access="${it.access}" data-start="${it.start}" data-end="${it.end || ''}">`
      + `<time>${time}</time><div class="pa-body">`
      + `<p class="pa-meta"><span class="pa-track">${bi(TRACKS[it.track])}</span><span class="pa-venue">${bi(it.venue)}</span><span class="pa-now" hidden>${bi({ es: 'Ahora', en: 'Now' })}</span></p>`
      + (it.kicker ? `<p class="pa-kicker">${bi(it.kicker)}</p>` : '')
      + `<h3>${bi(it.title)}</h3>`
      + (it.people ? `<p class="pa-people">${bi(it.people)}</p>` : '')
      + (it.desc ? `<p class="pa-desc">${bi(it.desc)}</p>` : '')
      + (access ? `<p class="pa-access">${bi(access)}</p>` : '')
      + `</div></li>`;
  };
  const tabs = days.map((d, i) => `<button type="button" role="tab" class="pa-tab" id="pa-tab-${d.id}" aria-controls="pa-day-${d.id}" aria-selected="${d.id === '09'}" data-day="${d.id}" data-date="${d.date}">${bi(d.short)}</button>`).join('');
  const panels = days.map((d) => {
    const list = items.filter((it) => it.day === d.id).map(row).join('');
    return `<section class="pa-day" role="tabpanel" id="pa-day-${d.id}" aria-labelledby="pa-tab-${d.id}" data-day="${d.id}" data-date="${d.date}"${d.id === '09' ? '' : ' hidden'}>`
      + `<header class="pa-day-head"><h2>${bi(d.title)}</h2><p>${bi(d.lede)}</p></header>`
      + `<ol class="pa-list">${list}</ol><p class="pa-empty" hidden>${bi({ es: 'No hay actividades de este tipo este día.', en: 'No sessions of this type on this day.' })}</p></section>`;
  }).join('');
  const file = 'dist/program/index.html';
  const html = await readFile(file, 'utf8');
  assert.ok(html.includes('<!--AGENDA-TABS-->') && html.includes('<!--AGENDA-->'), 'Program: markers missing');
  await writeFile(file, html.replace('<!--AGENDA-TABS-->', tabs).replace('<!--AGENDA-->', panels));
  console.log(`Program: ${items.length} sessions over ${days.length} days.`);
}
