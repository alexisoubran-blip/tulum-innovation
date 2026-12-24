import { cp, mkdir, rm, readFile, writeFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("styles.css", "dist/styles.css");
await cp("script.js", "dist/script.js");
await cp("assets", "dist/assets", { recursive: true });
await cp("whale-tank", "dist/whale-tank", { recursive: true });
await cp("festival-2026", "dist/festival-2026", { recursive: true });
await cp("sponsorship", "dist/sponsorship", { recursive: true });
await cp("partners", "dist/partners", { recursive: true, filter: (src) => !src.endsWith(".local.html") });
await cp("cenote", "dist/cenote", { recursive: true });
await cp("el-faro", "dist/el-faro", { recursive: true, filter: (src) => !src.endsWith("build.mjs") });
await cp("mezcal", "dist/mezcal", { recursive: true });
await cp("leaderboard", "dist/leaderboard", { recursive: true });
await cp("s", "dist/s", { recursive: true });
await cp("passes", "dist/passes", { recursive: true });
await cp("vende", "dist/vende", { recursive: true });
await cp("embajador", "dist/embajador", { recursive: true });
await cp("socios", "dist/socios", { recursive: true });
await cp("vota", "dist/vota", { recursive: true });
await cp("mc", "dist/mc", { recursive: true }); // unlisted MC guide: not in nav, sitemap or brand routes
await cp("menu", "dist/menu", { recursive: true }); // Mera Spiaggia menu, QR target of the printed Menú Express
await cp("en-vivo", "dist/en-vivo", { recursive: true }); // ISYOÜ live player
await cp("terminal", "dist/terminal", { recursive: true });
await cp("tech-week", "dist/tech-week", { recursive: true });
await cp("gala", "dist/gala", { recursive: true });
await cp("brand-kit", "dist/brand-kit", { recursive: true });
await cp("community", "dist/community", { recursive: true });
await cp("networking", "dist/networking", { recursive: true });
await cp("cyber-week", "dist/cyber-week", { recursive: true });
await cp("schedule", "dist/schedule", { recursive: true, filter: (src) => !src.endsWith("sample.json") });
await cp("alexis-soubran-tif-cmo", "dist/alexis-soubran-tif-cmo", { recursive: true });
await cp("alexis-soubran-TIF-CMO", "dist/alexis-soubran-TIF-CMO", { recursive: true });
await cp("home-v2", "dist/home-v2", { recursive: true });
await cp("program", "dist/program", { recursive: true, filter: (src) => !src.endsWith("build.mjs") });
await cp("tickets", "dist/tickets", { recursive: true });
await cp("speakers", "dist/speakers", { recursive: true });
await cp("festival-shell.css", "dist/festival-shell.css");
await cp("health", "dist/health", { recursive: true });
await cp("admin", "dist/admin", { recursive: true });
await cp("checkout", "dist/checkout", { recursive: true });
await cp("boleto", "dist/boleto", { recursive: true });
await cp("2027", "dist/2027", { recursive: true }); // TIF 2027 edition page (GEO)
await cp("2026", "dist/2026", { recursive: true }); // TIF 2026 recap archive (GEO)
await cp("press-release-2026", "dist/press/tif-2026", { recursive: true }); // TIF 2026 press release
await cp("edicion", "dist/edicion", { recursive: true });
await cp("convocatorias", "dist/convocatorias", { recursive: true }); // TIF 2027 open calls
await cp("vendedor", "dist/vendedor", { recursive: true }); // seller dashboard (login by email code)
await cp("sitemap.xml", "dist/sitemap.xml");
await cp("robots.txt", "dist/robots.txt");

// The approved home-v2 is the homepage source of truth. Keep its assets at
// their existing absolute URLs so subpages and the approved design stay intact.
const source = await readFile("home-v2/index.html", "utf8");
const canonical = "https://www.tuluminnovationfest.com/";
const description = "Save the date: Tulum Innovation Fest 2027, Living in the Now, December 7–12, 2027 in Tulum, Mexico. Founders Pass on sale at USD 100. TIF 2026 (December 9–12, IKAL Arena) recap, Whale Tank finalists and highlights.";
const home = source
  .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${description}" />`)
  .replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    '<meta name="robots" content="index,follow,max-image-preview:large" />')
  .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${canonical}" />`)
  .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${canonical}" />`);

// Fail the deployment rather than publish a preview-only or altered layout.
const head = home.slice(0, home.indexOf("</head>"));
assert.ok(home.includes('class="v2-hero"'), "Expected the approved v2 homepage");
assert.ok(head.includes(`content="${description}"`), "Missing public description");
assert.ok(head.includes('content="index,follow,max-image-preview:large"'), "Missing public robots metadata");
assert.ok(head.includes(`<link rel="canonical" href="${canonical}"`), "Incorrect homepage canonical");
assert.ok(head.includes(`<meta property="og:url" content="${canonical}"`), "Incorrect social URL");
assert.ok(!/noindex|nofollow|noarchive|Internal preview/i.test(head), "Preview metadata must not reach the homepage");
assert.equal(home.slice(home.indexOf("</head>")), source.slice(source.indexOf("</head>")), "Homepage content and scripts must remain unchanged");

await writeFile("dist/index.html", home);
console.log("Homepage: approved home-v2 published at /; public SEO metadata verified; content, scripts and asset URLs preserved.");

// Sourced press coverage is generated after the homepage preservation checks.
const { buildPress } = await import('./press/build.mjs');
await buildPress();

// Public lineup groups are generated after press without changing the hero.
const { buildRoster } = await import('./roster/build.mjs');
await buildRoster();

const { buildPartnerships } = await import('./partnerships/build.mjs');
await buildPartnerships();

const { buildProgram } = await import('./program/build.mjs');
await buildProgram();

const { buildElFaro } = await import('./el-faro/build.mjs');
await buildElFaro();

const { buildEditorial, buildAEO } = await import('./aeo/build.mjs');
await buildEditorial();

// Apply the homepage design system after all generated content is complete.
const { buildBrand } = await import('./brand/build.mjs');
await buildBrand();
await buildAEO();

// Use the same absolute favicon URL on every published HTML page.
async function applyFavicon(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      await applyFavicon(path);
    } else if (entry.name.endsWith('.html')) {
      const html = await readFile(path, 'utf8');
      assert.ok(/<\/head>/i.test(html), `Missing head in ${path}`);
      const updated = html
        .replace(/<link\b[^>]*\brel=["'](?:shortcut\s+)?icon["'][^>]*>\s*/gi, '')
        .replace(/<\/head>/i, '  <link rel="icon" type="image/svg+xml" href="/assets/signal-mark.svg" />\n</head>');
      await writeFile(path, updated);
    }
  }
}
await applyFavicon('dist');
await readFile('dist/assets/signal-mark.svg');
console.log('Favicon: shared icon applied to every published HTML page.');

// Fail the deployment if the reported Event/ProfilePage issues regress.
await import('./scripts/validate-structured-data.mjs');
