import {readFile,writeFile,mkdir,cp,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin='https://www.tuluminnovationfest.com';
const date='2026-10-09';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=s=>JSON.stringify(s).replace(/</g,'\\u003c');
const bi=(en,es)=>`<span data-en>${esc(en)}</span><span data-es>${esc(es)}</span>`;
const author={'@type':'Person','@id':`${origin}/alexis-soubran-tif-cmo#alexis`,name:'Alexis Soubran',url:`${origin}/alexis-soubran-tif-cmo`,jobTitle:'CMO, Tulum Innovation Fest; CEO, Minimalist Agency',sameAs:['https://alexisoubran.com/']};
const org={'@type':'Organization','@id':`${origin}/#organization`,name:'Tulum Innovation Fest',url:origin+'/',logo:origin+'/assets/tulum-innovation-fest-logo.png',sameAs:['https://www.instagram.com/tulumcryptofest/','https://www.youtube.com/@tulumcryptofest','https://www.linkedin.com/company/81967764/','https://x.com/TulumCryptoFest']};
const updated='2026-12-16'; // last GEO content update (TIF 2027 announced, TIF 2026 archived)
const place={'@type':'Place',name:'IKAL Arena',address:{'@type':'PostalAddress',addressLocality:'Tulum',addressRegion:'Quintana Roo',addressCountry:'MX'}};
const series={'@type':'EventSeries','@id':origin+'/#series',name:'Tulum Innovation Fest',alternateName:['TIF','Tulum Crypto Fest'],description:'Annual festival in Tulum, Mexico, connecting founders, investors, technology leaders and creators through talks, startup programs, networking and culture.',url:origin+'/',organizer:{'@id':org['@id']},subEvent:[{'@id':origin+'/#event-2026'},{'@id':origin+'/#event-2027'}]};
export const event2027={'@type':'Event','@id':origin+'/#event-2027',name:'Tulum Innovation Fest 2027',alternateName:'TIF 2027 · Living in the Now',description:'Tulum Innovation Fest 2027, Living in the Now: six days of technology, culture, innovation and impact in Tulum, Mexico, December 7–12, 2027. Founders Pass on sale at USD 100.',startDate:'2027-12-07',endDate:'2027-12-12',eventStatus:'https://schema.org/EventScheduled',eventAttendanceMode:'https://schema.org/OfflineEventAttendanceMode',location:{'@type':'Place',name:'Tulum',address:{'@type':'PostalAddress',addressLocality:'Tulum',addressRegion:'Quintana Roo',addressCountry:'MX'}},image:[origin+'/assets/og-tif2027.jpg',origin+'/assets/tif2027-save-the-date.webp'],url:origin+'/2027',organizer:{'@id':org['@id']},superEvent:{'@id':origin+'/#series'},offers:{'@type':'Offer',name:'Founders Pass · TIF 2027',price:'100.00',priceCurrency:'USD',availability:'https://schema.org/InStock',validFrom:'2026-12-16',url:origin+'/checkout?pass=founders-2027'}};
export const geoGraph={'@context':'https://schema.org','@graph':[series,event2027]};
const faqs=[
 ['When is Tulum Innovation Fest 2027?','Tulum Innovation Fest 2027, Living in the Now, takes place December 7–12, 2027 in Tulum, Quintana Roo, Mexico.','¿Cuándo es Tulum Innovation Fest 2027?','Tulum Innovation Fest 2027, Living in the Now, se realiza del 7 al 12 de diciembre de 2027 en Tulum, Quintana Roo, México.'],
 ['How much is the TIF 2027 Founders Pass?','The Founders Pass for TIF 2027 costs USD 100 and is on sale now on the official checkout at tuluminnovationfest.com. It is charged in MXN at the day’s exchange rate.','¿Cuánto cuesta el Founders Pass de TIF 2027?','El Founders Pass de TIF 2027 cuesta USD 100 y ya está a la venta en el checkout oficial de tuluminnovationfest.com. Se cobra en MXN al tipo de cambio del día.'],
 ['What is Tulum Innovation Fest?','Tulum Innovation Fest (TIF) is an annual festival in Tulum, Mexico, that connects founders, investors, technology leaders and creators through talks, the Whale Tank startup program, networking, culture and nights.','¿Qué es Tulum Innovation Fest?','Tulum Innovation Fest (TIF) es un festival anual en Tulum, México, que conecta a founders, inversionistas, líderes de tecnología y creadores mediante charlas, el programa de startups Whale Tank, networking, cultura y noches.'],
 ['How did TIF 2026 go?','TIF 2026 took place December 9–12, 2026 at IKAL Arena in Tulum, with a public lineup of more than 50 speakers, a Whale Tank cohort of 23 startups and 5 finalists in the grand final. The full recap is at tuluminnovationfest.com/2026.','¿Cómo fue TIF 2026?','TIF 2026 se realizó del 9 al 12 de diciembre de 2026 en IKAL Arena, Tulum, con un lineup público de más de 50 speakers, una cohorte de Whale Tank de 23 startups y 5 finalistas en la gran final. El resumen completo está en tuluminnovationfest.com/2026.'],
 ['What is Whale Tank?','Whale Tank is the TIF startup program: investment readiness, mentorship, pitch preparation and a live final in front of investors. Participation does not guarantee investment.','¿Qué es Whale Tank?','Whale Tank es el programa de startups de TIF: preparación para inversión, mentoría, preparación de pitch y una final en vivo frente a inversionistas. Participar no garantiza inversión.'],
 ['How can my brand sponsor TIF 2027?','Brands can join the TIF 2027 list as sponsors on the homepage form or see the sponsorship page to receive the 2027 deck before anyone else.','¿Cómo puede mi marca patrocinar TIF 2027?','Las marcas pueden anotarse como sponsor en el formulario de la página principal o ver la página de patrocinios para recibir el deck 2027 antes que nadie.'],
];
const faqSchema={'@context':'https://schema.org','@type':'FAQPage','@id':origin+'/#faq',inLanguage:'en',mainEntity:faqs.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))};
const gtm=(await readFile('home-v2/index.html','utf8')).match(/<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->/)?.[0]||'';
const article=JSON.parse(await readFile('aeo/article.json','utf8'));
const path='/blog/'+article.slug;
// Additional posts: one JSON file per article in aeo/posts (newest first on /blog).
const md=s=>esc(s).replace(/\[([^\]]+)\]\(([^)]+)\)/g,(_,t,u)=>`<a href="${u}"${/^https?:/.test(u)?' target="_blank" rel="noopener noreferrer"':''}>${t}</a>`);
const posts=[];
for(const f of (await readdir('aeo/posts')).filter(f=>f.endsWith('.json')).sort())posts.push(JSON.parse(await readFile('aeo/posts/'+f,'utf8')));
posts.sort((a,b)=>b.published.localeCompare(a.published));
const postPath=p=>'/blog/'+p.slug;
function renderPost(p){
 const route=postPath(p);
 const people=p.people?.length?`<section class="aeo-people" aria-label="Inversionistas de Whale Tank en la lista">${p.people.map(x=>`<article><img src="${x.photo}" alt="${esc(x.name)}" width="480" height="600" loading="lazy"><div><h3>${esc(x.name)}</h3><p class="aeo-people-list"><span>En la lista</span>${esc(x.listing)}</p><p class="aeo-people-tif"><span>En TIF</span>${esc(x.tif)}</p>${x.linkedin?`<a href="${x.linkedin}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>`:''}</div></article>`).join('')}</section>`:'';
 const body=p.sections.map(x=>`<section><h2>${esc(x.heading)}</h2>${x.paragraphs.map(t=>`<p>${md(t)}</p>`).join('')}</section>`).join('');
 const source=p.source?`<p class="aeo-source">Fuente: <a href="${p.source.url}" target="_blank" rel="noopener noreferrer">${esc(p.source.label)}</a></p>`:'';
 const byline=`<p class="aeo-byline">Por <a href="/alexis-soubran-tif-cmo" rel="author">Alexis Soubran</a> · Publicado el <time datetime="${p.published}">${esc(p.publishedLabel)}</time></p>`;
 const content=`<div class="aeo-wrap"><div class="aeo-article-header"><p class="aeo-kicker"><a href="/blog">Blog TIF</a> / ${esc(p.category)}</p><h1>${esc(p.title)}</h1><p class="aeo-lead">${esc(p.description)}</p>${byline}</div>${p.hero.inArticle===false?'':`<figure class="aeo-photo"><img src="${p.hero.src}" alt="${esc(p.hero.alt)}" width="${p.hero.width}" height="${p.hero.height}" fetchpriority="high"><figcaption>${esc(p.hero.caption)}</figcaption></figure>`}</div><article class="aeo-copy">${(p.intro||[]).map(t=>`<p>${md(t)}</p>`).join('')}${people}${body}${source}<nav class="aeo-links" aria-label="Información oficial"><a href="/whale-tank">Convocatoria Whale Tank</a><a href="/speakers">Speakers 2026</a><a href="/program">Programa</a><a href="/sponsorship">Patrocinios</a><a href="/tickets">Boletos</a></nav><aside class="aeo-author"><h2>Sobre el autor</h2><p>Alexis Soubran es CMO de Tulum Innovation Fest y CEO de Minimalist Agency. Trabaja en estrategia de marca, crecimiento y revenue para empresas en México y Latinoamérica.</p><a href="/alexis-soubran-tif-cmo" rel="author">Ver perfil de Alexis Soubran</a></aside></article>`;
 const schema={'@context':'https://schema.org','@graph':[org,author,{'@type':'BlogPosting','@id':origin+route+'#article',headline:p.title,description:p.description,datePublished:p.published,dateModified:p.published,inLanguage:'es-MX',author:{'@id':author['@id']},publisher:{'@id':org['@id']},image:[origin+p.hero.src],mainEntityOfPage:{'@id':origin+route+'#webpage'},citation:p.source?.url,about:[{'@id':origin+'/#event-2026'},{'@type':'Thing',name:'Whale Tank'}],mentions:(p.people||[]).map(x=>({'@type':'Person',name:x.name,sameAs:x.linkedin}))}]};
 return shell(p.title,p.description,route,content,schema,p.hero.og||p.hero.src).replace('</head>',`<meta name="author" content="Alexis Soubran"><meta property="article:published_time" content="${p.published}"><meta property="article:modified_time" content="${p.published}"></head>`);
}
const articleBody=article.sections.map(s=>`<section><h2>${esc(s.heading)}</h2>${s.paragraphs.map(p=>`<p>${esc(p)}</p>`).join('')}</section>`).join('');
const articleSchema={'@context':'https://schema.org','@graph':[org,author,{'@type':'BlogPosting','@id':origin+path+'#article',headline:article.title,description:article.description,datePublished:article.published,dateModified:article.published,inLanguage:'es-MX',author:{'@id':author['@id']},publisher:{'@id':org['@id']},image:[origin+'/assets/editorial/mvs-sin-filtros-estudio.webp',origin+'/assets/editorial/alexis-soubran-ron-oliver-mvs.webp'],mainEntityOfPage:{'@id':origin+path+'#webpage'},about:[{'@id':origin+'/#event-2026'},{'@type':'Thing',name:'Whale Tank'}]}]};
const shell=(title,description,route,content,schema,image='/assets/editorial/mvs-sin-filtros-estudio.webp')=>`<!doctype html><html lang="es-MX" data-lang="es"><head>${gtm}<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | TIF</title><meta name="description" content="${esc(description)}"><meta name="robots" content="index,follow,max-image-preview:large"><meta name="theme-color" content="#00080b"><link rel="canonical" href="${origin+route}"><meta property="og:type" content="${route.startsWith('/blog/')?'article':'website'}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${origin+route}"><meta property="og:image" content="${origin}${image}"><meta property="og:locale" content="es_MX"><link rel="stylesheet" href="/aeo/styles.css?v=20261009"><script type="application/ld+json">${json(schema)}</script></head><body class="aeo-editorial"><a class="skip-link" href="#main">Ir al contenido</a><header><a href="/">Tulum Innovation Fest</a></header><main id="main">${content}</main><footer><a href="/">Tulum Innovation Fest</a></footer></body></html>`;
export async function buildEditorial(){
 await mkdir('dist/blog/'+article.slug,{recursive:true});await mkdir('dist/aeo',{recursive:true});await cp('aeo/styles.css','dist/aeo/styles.css');
 const byline=`<p class="aeo-byline">Por <a href="/alexis-soubran-tif-cmo" rel="author">Alexis Soubran</a> · Publicado y actualizado el <time datetime="${date}">9 de octubre de 2026</time></p>`;
 const content=`<div class="aeo-wrap"><div class="aeo-article-header"><p class="aeo-kicker"><a href="/blog">Blog TIF</a> / Innovación y emprendimiento</p><h1>${esc(article.title)}</h1><p class="aeo-lead">${esc(article.description)}</p>${byline}</div><figure class="aeo-photo"><img src="/assets/editorial/mvs-sin-filtros-estudio.webp" alt="Participación de Alexis Soubran en el estudio de MVS" width="1280" height="960" fetchpriority="high"><figcaption>En el estudio de MVS durante la participación en Sin Filtros. Foto del archivo de Alexis Soubran.</figcaption></figure></div><article class="aeo-copy">${articleBody}<figure class="aeo-photo"><img src="/assets/editorial/alexis-soubran-ron-oliver-mvs.webp" alt="Alexis Soubran y Ron Oliver frente al logo de MVS Radio" width="1280" height="960" loading="lazy"><figcaption>Alexis Soubran y Ron Oliver en MVS. Foto del archivo de Alexis Soubran.</figcaption></figure><nav class="aeo-links" aria-label="Información oficial"><a href="/whale-tank">Convocatoria Whale Tank</a><a href="/speakers">Speakers 2026</a><a href="/program">Programa</a><a href="/sponsorship">Patrocinios</a><a href="/#tickets">Boletos</a></nav><aside class="aeo-author"><h2>Sobre el autor</h2><p>Alexis Soubran es CMO de Tulum Innovation Fest y CEO de Minimalist Agency. Trabaja en estrategia de marca, crecimiento y revenue para empresas en México y Latinoamérica.</p><a href="/alexis-soubran-tif-cmo" rel="author">Ver perfil de Alexis Soubran</a></aside></article>`;
 await writeFile('dist'+path+'/index.html',shell(article.title,article.description,path,content,articleSchema).replace('</head>',`<meta name="author" content="Alexis Soubran"><meta property="article:published_time" content="${date}"><meta property="article:modified_time" content="${date}"></head>`));
 for(const p of posts){await mkdir('dist'+postPath(p),{recursive:true});await writeFile('dist'+postPath(p)+'/index.html',renderPost(p));}
 const postCards=posts.map(p=>`<article class="aeo-index-card"><p class="aeo-kicker">${esc(p.publishedLabel)} · Alexis Soubran</p><h2><a href="${postPath(p)}">${esc(p.title)}</a></h2><p class="aeo-lead">${esc(p.description)}</p><a href="${postPath(p)}">Leer artículo →</a></article>`).join('');
 await writeFile('dist/blog/index.html',shell('Blog de Tulum Innovation Fest','Perspectivas de Alexis Soubran sobre TIF, emprendimiento e inversión.','/blog',`<div class="aeo-wrap"><div class="aeo-article-header"><p class="aeo-kicker">Tulum Innovation Fest</p><h1>Innovación y emprendimiento</h1><p class="aeo-lead">Notas y perspectivas sobre el festival, founders e inversión.</p></div>${postCards}<article class="aeo-index-card"><p class="aeo-kicker">9 de octubre de 2026 · Alexis Soubran</p><h2><a href="${path}">${esc(article.title)}</a></h2><p class="aeo-lead">${esc(article.description)}</p><a href="${path}">Leer artículo →</a></article></div>`,{'@context':'https://schema.org','@type':'Blog',name:'Blog de Tulum Innovation Fest',url:origin+'/blog',publisher:org}));
}
function textFromHTML(s){return s.replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<style\b[\s\S]*?<\/style>/gi,'').replace(/<!--[^]*?-->/g,'').replace(/<span\b[^>]*\bdata-(?:tif-)?es\b[^>]*>[^]*?<\/span>/g,'').replace(/<[^>]+\b(?:hidden|aria-hidden="true")[^>]*>[^]*?<\/(?:span|div|figure)>/g,'').replace(/<img\b[^>]*alt="([^"]+)"[^>]*>/gi,(_,alt)=>` ${alt} `).replace(/<h([1-6])\b[^>]*>/gi,(_,n)=>'\n\n'+'#'.repeat(Number(n))+' ').replace(/<a\b[^>]*href="([^"]+)"[^>]*>([^]*?)<\/a>/g,(_,u,t)=>`[${t.replace(/<[^>]+>/g,'')}](${u.startsWith('/')?origin+u:u})`).replace(/<\/(?:p|h[1-6]|div|section|article|li|summary|figcaption)>|<br\s*\/?>/gi,'\n\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/[ \t]+/g,' ').replace(/(#{1,6})[ \n]+/g,'$1 ').replace(/\n\s*\n(?:\s*\n)+/g,'\n\n').trim();}
export async function buildAEO(){
 const rosterData=JSON.parse(await readFile('roster/data.json','utf8'));const roster=Object.fromEntries(Object.entries(rosterData).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length]));
 const startups=(await readdir('whale-tank',{withFileTypes:true})).filter(e=>e.isDirectory()).length;
 let home=await readFile('dist/index.html','utf8');
 const faq=`<section class="aeo-section" id="faq" aria-labelledby="aeo-faq-title"><div class="aeo-wrap"><p class="aeo-kicker">${bi('Plan your visit','Planea tu visita')}</p><h2 id="aeo-faq-title">${bi('TIF 2027: your questions answered','TIF 2027: preguntas frecuentes')}</h2><div class="aeo-faq">${faqs.map(([q,a,qs,as])=>`<details><summary>${bi(q,qs)}</summary><p>${bi(a,as)}</p></details>`).join('')}</div><nav class="aeo-links" aria-label="Festival information"><a href="/speakers">Speakers</a><a href="/program">${bi('Program','Programa')}</a><a href="/whale-tank">Whale Tank</a><a href="/sponsorship">${bi('Sponsorships','Patrocinios')}</a></nav><p class="aeo-review">${bi('Festival information updated December 16, 2026.','Información del festival actualizada el 16 de diciembre de 2026.')}</p></div></section>`;
 const latest=posts[0];
 const teaser=latest?`<section class="aeo-section" aria-labelledby="aeo-blog-title"><div class="aeo-wrap aeo-editorial-card"><a href="${postPath(latest)}"><img src="${latest.hero.src}" alt="${esc(latest.hero.alt)}" width="${latest.hero.width}" height="${latest.hero.height}" loading="lazy"></a><div><p class="aeo-kicker">Blog / ${esc(latest.category)}</p><h2 id="aeo-blog-title">${bi(latest.teaser.titleEn,latest.teaser.titleEs)}</h2><p>${bi(latest.teaser.en,latest.teaser.es)}</p><a class="btn btn-ghost" href="${postPath(latest)}">${bi('Read the article','Leer artículo')}</a> <a class="aeo-more" href="/blog">${bi('All articles →','Todos los artículos →')}</a></div></div></section>`:`<section class="aeo-section" aria-labelledby="aeo-blog-title"><div class="aeo-wrap aeo-editorial-card"><a href="${path}"><img src="/assets/editorial/mvs-sin-filtros-estudio.webp" alt="Alexis Soubran at the MVS studio" width="1280" height="960" loading="lazy"></a><div><p class="aeo-kicker">Blog / Alexis Soubran</p><h2 id="aeo-blog-title">${bi('TIF and Whale Tank at MVS','TIF y Whale Tank en MVS')}</h2><p>${bi('Alexis Soubran shares his perspective following his participation with Ron Oliver in Sin Filtros. Article in Spanish.','Alexis Soubran comparte su perspectiva tras participar con Ron Oliver en Sin Filtros.')}</p><a class="btn btn-ghost" href="${path}">${bi('Read the article','Leer artículo')}</a></div></div></section>`;
 home=home.replace('<section class="v2-tickets',faq+teaser+'<section class="v2-tickets').replace('</head>',`<link rel="stylesheet" href="/aeo/styles.css?v=20261009"><script type="application/ld+json">${json(faqSchema)}</script><script type="application/ld+json">${json(geoGraph)}</script></head>`);
 assert.ok(home.includes('id="aeo-faq-title"'));await writeFile('dist/index.html',home);
 const pages=[];
 async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory())await walk(p);else if(e.name.endsWith('.html'))pages.push(p);}}
 await walk('dist');await mkdir('dist/markdown',{recursive:true});
 const publicRoutes=[];
 for(const file of pages){
  if(file.includes('/health/'))continue;
  let html=await readFile(file,'utf8');
  // Private pages (admin, checkout, tickets) are noindex: never list them in llms.txt or Markdown.
  if(/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(html))continue;
  const route=file==='dist/index.html'?'/':'/'+file.slice(5).replace(/\/index\.html$/,'');
  const canonical=html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/)?.[1]||origin+route;
  const title=html.match(/<title\b[^>]*>([^]*?)<\/title>/)?.[1]||'Tulum Innovation Fest';
  const description=html.match(/<meta\b[^>]*name="description"[^>]*content="([^"]*)"/)?.[1]||'Tulum Innovation Fest 2027: December 7–12, 2027, Tulum, Mexico. Founders Pass USD 100.';
  const md='/markdown/'+(route==='/'?'index':route.slice(1).replaceAll('/','-'))+'.md';
  const main=html.match(/<main\b[^>]*>([^]*?)<\/main>/)?.[1]||'';
  await writeFile('dist'+md,`# ${textFromHTML(title)}\n\nSource: ${canonical}\n\nUpdated: ${updated}\n\n${textFromHTML(main)}\n`);
  html=html.replace(/<script type="application\/ld\+json">([^]*?)<\/script>/g,(whole,content)=>{
   const data=JSON.parse(content);
   function normalize(obj){if(!obj||typeof obj!=='object')return;if(obj['@type']==='Event'&&obj.name==='Tulum Innovation Fest 2026'){obj['@id']=origin+'/#event-2026';obj.location=place;obj.organizer=org;obj.superEvent={'@id':origin+'/#series'};obj.url=origin+'/2026';if(obj.offers){const o=Array.isArray(obj.offers)?obj.offers:[obj.offers];o.forEach(x=>{x.availability='https://schema.org/SoldOut';});}}
    if(obj['@type']==='Organization'&&obj.name==='Tulum Innovation Fest')Object.assign(obj,org);
    for(const value of Object.values(obj)){if(Array.isArray(value))value.forEach(normalize);else if(value&&typeof value==='object')normalize(value);}}
   normalize(data);return `<script type="application/ld+json">${json(data)}</script>`;
  });
  const image=html.match(/<meta\b[^>]*property="og:image"[^>]*content="([^"]+)"/)?.[1]||origin+'/assets/tulum-innovation-fest-logo.png';
  let tags=`<link rel="alternate" type="text/markdown" href="${md}" title="Markdown version"><meta name="date" content="${updated}">`;
  for(const [name,value] of [['twitter:card','summary_large_image'],['twitter:title',textFromHTML(title)],['twitter:description',textFromHTML(description)],['twitter:image',image]])if(!html.includes(`name="${name}"`))tags+=`<meta name="${name}" content="${esc(value)}">`;
  tags+=`<script type="application/ld+json">${json({'@context':'https://schema.org','@graph':[org,{'@type':'WebPage','@id':canonical+'#webpage',url:canonical,name:textFromHTML(title),description:textFromHTML(description),dateModified:updated,isPartOf:{'@id':origin+'/#website'},publisher:{'@id':org['@id']},...(route==='/'||route==='/2027'?{mainEntity:{'@id':origin+'/#event-2027'}}:route==='/2026'?{mainEntity:{'@id':origin+'/#event-2026'}}:{})},{'@type':'WebSite','@id':origin+'/#website',url:origin+'/',name:'Tulum Innovation Fest',publisher:{'@id':org['@id']}}]})}</script>`;
  html=html.replace('</head>',tags+'</head>');
  // Text alternatives for remaining meaningful image sources; decorative media stays empty.
  html=html.replace(/<img\b[^>]*>/gi,tag=>{if(/\balt\s*=/.test(tag))return tag;const src=tag.match(/\bsrc="([^"]+)"/)?.[1]||'';const name=src.split('/').at(-1).replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ');return tag.replace(/\s*\/?>(?=$)/,` alt="${esc(name)}">`);});
  await writeFile(file,html);if(!file.includes('/home-v2/')&&!file.includes('/alexis-soubran-TIF-CMO/'))publicRoutes.push([route,md]);
 }
 const llms=`# Tulum Innovation Fest

> Tulum Innovation Fest (TIF) is an annual festival in Tulum, Quintana Roo, Mexico, connecting founders, investors, technology leaders and creators. The next edition is TIF 2027, "Living in the Now", December 7–12, 2027 in Tulum. The Founders Pass for TIF 2027 is on sale at USD 100. The previous edition, TIF 2026, took place December 9–12, 2026 at IKAL Arena, Tulum.

## TIF 2027 (next edition)
- Name: Tulum Innovation Fest 2027 · Living in the Now
- Dates: December 7–12, 2027 (six days)
- Place: Tulum, Quintana Roo, Mexico
- Founders Pass: USD 100, on sale now at ${origin}/checkout?pass=founders-2027 (charged in MXN at the day's rate)
- Overview and FAQ: ${origin}/2027
- Sponsors and guest list: ${origin}/#tif2027 and ${origin}/sponsorship
- Open calls 2027 (speakers, sponsors, partners, media, ambassadors, volunteers, DJs and musicians, wellness, mentors and investors, Whale Tank 2027 startups): ${origin}/convocatorias

## TIF 2026 (past edition, archived)
- Dates: December 9–12, 2026, IKAL Arena, Tulum; Tulum Tech Week side events on December 7–8, 2026
- Public lineup: ${roster.speakers} speakers, ${roster.investors} investors and ${roster.mentors} mentors listed on ${origin}/speakers
- Whale Tank 2026: ${startups} startups in the cohort; finalists Tincadia, Nawaiam, AppDoctors, Imanku and BioTitan Nanotechnology; Nawaiam received a pass to Ibiza Tech Forum 2027
- Public Whale Tank vote: 7,744 voters
- Recap: ${origin}/2026 · 2026 program archive: ${origin}/program
- Official press release (Dec 17, 2026): ${origin}/press/tif-2026
- Key 2026 names in the official program: Scott Page (Pink Floyd), Evan Luthra (KOL Capital), Vinnie Gasca (Vinnie G Corp), Moisés Zonana (Soda Capital), Pablo González (Bitso co-founder), Rodrigo Zamudio (GBM), Yehuda Berg, Álvaro Zúñiga (FuXion); The OGs of Tulum panel; investors from Wealthing VC Club, LATAM-Israel Ventures, 401 Accelerator, Impacta VC, QROOM Holding, Dalus Capital, LIP Capital, Meridian75, AngelHub Ventures, Angel Ventures and ParqueTec México

## Official pages
${publicRoutes.map(([r,md])=>`- [${r==='/'?'Festival overview':r.slice(1)}](${origin+r}): [Markdown](${origin+md})`).join('\n')}

## Important context
- Pages about the 2026 program, speakers, El Faro and Mezcal describe the past edition (December 2026). The 2027 lineup has not been announced.
- Whale Tank participation and pitches do not guarantee investment.
- Prices are set on the official checkout of tuluminnovationfest.com.
- The MVS blog article is an author perspective by Alexis Soubran, not an interview transcript.
- Last content update: ${updated}.
`;
 await writeFile('dist/markdown/index.md',`# Tulum Innovation Fest

Official source: ${origin}/

Updated: ${updated}

The next edition is TIF 2027 · Living in the Now, December 7–12, 2027 in Tulum, Quintana Roo, Mexico. Founders Pass: USD 100, on sale at ${origin}/checkout?pass=founders-2027.

TIF 2026 took place December 9–12, 2026 at IKAL Arena, Tulum. Recap: ${origin}/2026.

${faqs.map(([q,a])=>`## ${q}\n\n${a}`).join('\n\n')}

## Official links

${publicRoutes.map(([r])=>`- [${r==='/'?'Festival overview':r.slice(1)}](${origin+r})`).join('\n')}
`);
 await writeFile('dist/llms.txt',llms);
 let sitemap=await readFile('dist/sitemap.xml','utf8');sitemap=sitemap.replace(/<lastmod>[^<]+<\/lastmod>/g,`<lastmod>${updated}</lastmod>`);
 for(const r of ['/2027','/convocatorias','/2026','/blog',path,...posts.map(postPath),'/festival-2026','/tickets'])if(!sitemap.includes(`<loc>${origin+r}</loc>`))sitemap=sitemap.replace('</urlset>',`  <url><loc>${origin+r}</loc><lastmod>${updated}</lastmod>${r==='/2027'?'<priority>1.0</priority>':r==='/2026'?'<priority>0.9</priority>':''}</url>\n</urlset>`);
 await writeFile('dist/sitemap.xml',sitemap);
 console.log(`AEO: visible FAQs, author blog, linked schemas, Twitter cards, llms.txt and Markdown for ${publicRoutes.length} public pages.`);
}
