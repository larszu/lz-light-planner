// ───────────────────────────────────────────────────────────────────────────
// Browserlauf: die gebaute App, bedient wie von einem Menschen.
//
//   npm run browser:check                 baut nach /tmp und prueft
//   npm run browser:check -- --schreiben  legt die Sollbilder von diesem Rechner an
//
// Je Beispielplan (`fixtures/*.lightplan.json`):
//  1. Oeffnen ueber das Menue und wieder speichern: nichts fehlt, nichts ist anders.
//  2. Zeiger auf vier Punkte im Plan: die Statuszeile nennt die Lux aus
//     `*.soll.json`. Dieselben Zahlen prueft `lightcalc:check` ohne Browser.
//  3. Kamera senkrecht ueber einem dieser Punkte: in 3D steht dieselbe Zahl.
//  4. Bilder von 2D, 3D und Render gegen `soll/`, verkleinert auf 96 × 60 Felder.
//     Schrift und Kantenglaettung gehen darin unter, ein fehlendes Objekt nicht.
//     Die Sollbilder stammen vom Lauf auf GitHub: Bei einer gewollten Aenderung
//     liegen die neuen dort im Anhang `browserlauf`, Ordner `soll`. Ansehen, dann
//     ins Repo legen.
//
// Jede Meldung in der Konsole, jeder Absturz und jeder Zugriff ins Netz beendet
// den Lauf mit Fehler.
//
// playwright-core steht absichtlich nicht in package.json: nur dieser Lauf
// braucht es. Die Version steht in ci.yml.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = fileURLToPath(new URL('.', import.meta.url));
const REPO = join(HIER, '../..');
const schreiben = process.argv.includes('--schreiben');
const plaene = ['talk', 'hall', 'daylight'];
// Gerechnet wird ohne Grafikkarte, und der Rechner kann ausgelastet sein.
const FRIST = 120000;

let chromium;
try {
  // LP_PLAYWRIGHT: ein Ordner mit eigenem node_modules, falls es hier keins gibt.
  ({ chromium } = createRequire(join(process.env.LP_PLAYWRIGHT ?? REPO, 'package.json'))('playwright-core'));
} catch {
  const version = /playwright-core@([\d.]+)/.exec(readFileSync(join(REPO, '.github/workflows/ci.yml'), 'utf8'))?.[1];
  console.error('Der Browserlauf braucht playwright-core. Einmal holen, ohne package.json zu aendern:\n'
    + `  npm install --no-save playwright-core@${version}\n  npx playwright-core install --only-shell chromium`);
  process.exit(1);
}

const arbeit = mkdtempSync(join(tmpdir(), 'lp-browserlauf-'));
const ausgabe = process.env.LP_BILDER ?? join(arbeit, 'bilder');
mkdirSync(join(ausgabe, 'soll'), { recursive: true });
if (schreiben) mkdirSync(join(HIER, 'soll'), { recursive: true });
const dist = process.env.LP_DIST ?? join(arbeit, 'dist');
if (!process.env.LP_DIST) {
  const { build } = await import('vite');
  await build({ root: REPO, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
}

const art = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer((frage, antwort) => {
  const pfad = normalize(decodeURIComponent(new URL(frage.url, 'http://x').pathname));
  const datei = join(dist, pfad === '/' ? 'index.html' : pfad);
  if (!datei.startsWith(dist) || !existsSync(datei)) { antwort.writeHead(404).end(); return; }
  antwort.writeHead(200, { 'content-type': art[extname(datei)] ?? 'application/octet-stream' }).end(readFileSync(datei));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const adresse = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-color-profile=srgb'] });
const GROSS = { width: 1440, height: 900 };
const umgebung = await browser.newContext({ viewport: GROSS, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/Berlin', colorScheme: 'dark', reducedMotion: 'reduce' });

const fehler = [];
let ort = 'Start';
const melden = (was) => fehler.push(`${ort}: ${was}`);

// ── Bilder ─────────────────────────────────────────────────────────────────
const BREIT = 96, HOCH = 60;
umgebung.setDefaultTimeout(FRIST);
const labor = await umgebung.newPage();
/** Verkleinert ein PNG und gibt Farben und das kleine Bild zurueck. */
const klein = (png) => labor.evaluate(async ([quelle, b, h]) => {
  const bild = new Image(); bild.src = quelle; await bild.decode();
  // In Halbschritten: ein einziger grosser Schritt wuerde Pixel ueberspringen.
  let von = bild, w = bild.width, g = bild.height;
  while (w > b * 2 || g > h * 2) {
    const l = new OffscreenCanvas(Math.max(b, Math.ceil(w / 2)), Math.max(h, Math.ceil(g / 2)));
    l.getContext('2d').drawImage(von, 0, 0, l.width, l.height); von = l; w = l.width; g = l.height;
  }
  const ziel = document.createElement('canvas'); ziel.width = b; ziel.height = h;
  const stift = ziel.getContext('2d'); stift.drawImage(von, 0, 0, b, h);
  return { farben: [...stift.getImageData(0, 0, b, h).data], png: ziel.toDataURL('image/png').split(',')[1] };
}, [`data:image/png;base64,${png.toString('base64')}`, BREIT, HOCH]);

function abstand(a, b) {
  let summe = 0, anders = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    summe += d; if (d > 24) anders++;
  }
  return { mittel: summe / (a.length / 4), anders };
}

/** Wartet, bis das Bild steht (Modelle und Texturen laden nach), und vergleicht es. */
async function bildPruefen(seite, name) {
  const clip = await seite.locator('canvas').first().boundingBox();
  let vorher = null, jetzt = null;
  for (let i = 0; i < 40; i++) {
    const png = await seite.screenshot({ clip });
    jetzt = { ...await klein(png), gross: png };
    if (vorher && abstand(vorher.farben, jetzt.farben).mittel < 0.2) break;
    vorher = jetzt;
    await seite.waitForTimeout(500);
  }
  writeFileSync(join(ausgabe, `${name}.png`), jetzt.gross);
  writeFileSync(join(ausgabe, 'soll', `${name}.png`), Buffer.from(jetzt.png, 'base64'));
  const datei = join(HIER, 'soll', `${name}.png`);
  if (schreiben) { writeFileSync(datei, Buffer.from(jetzt.png, 'base64')); return; }
  // Erst alle Bilder ansehen, dann abbrechen: ein Lauf nennt so jede Abweichung.
  if (!existsSync(datei)) { melden(`Bild ${name}: kein Sollbild`); return; }
  const { mittel, anders } = abstand((await klein(readFileSync(datei))).farben, jetzt.farben);
  console.log(`  Bild ${name}: im Mittel ${mittel.toFixed(2)} von 255, ${anders} von ${BREIT * HOCH} Feldern anders`);
  if (!(mittel < 3 && anders < BREIT * HOCH * 0.01)) melden(`Bild ${name} sieht anders aus als das Sollbild`);
}

// ── Inhalt ─────────────────────────────────────────────────────────────────
/** Alles aus `soll` steht unveraendert in `ist`. Vorgaben darf die App ergaenzen. */
function enthalten(soll, ist, pfad = '') {
  if (soll && typeof soll === 'object') {
    assert.ok(ist && typeof ist === 'object', `${pfad} fehlt nach dem Speichern`);
    if (Array.isArray(soll)) assert.equal(ist.length, soll.length, `${pfad}: Anzahl`);
    for (const [k, v] of Object.entries(soll)) enthalten(v, ist[k], pfad ? `${pfad}.${k}` : k);
  } else assert.deepEqual(ist, soll, `${pfad} hat sich beim Oeffnen und Speichern geaendert`);
}

try {
  const seite = await umgebung.newPage();
  seite.on('pageerror', (e) => melden(`Absturz: ${e.message}`));
  // Der Treiber ohne Grafikkarte meldet jede Bildaufnahme als langsam.
  seite.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) melden(`Konsole (${m.type()}): ${m.text()}`); });
  seite.on('dialog', (d) => { melden(`unerwartetes Fenster: ${d.message()}`); void d.accept(); });
  await umgebung.route((url) => !url.href.startsWith(adresse) && !/^(data|blob):/.test(url.href), (weg) => { melden(`Zugriff ins Netz: ${weg.request().url()}`); return weg.abort(); });
  // Der Dateidialog des Systems: Oeffnen liefert, was hier bereitliegt, Speichern landet hier.
  await seite.addInitScript(() => {
    window.__bereit = []; window.__gespeichert = [];
    window.lightPlannerFiles = {
      open: async () => { const text = window.__bereit.shift(); return text ? { name: 'plan.lightplan.json', text } : null; },
      save: async (json, name) => { window.__gespeichert.push(json); return { name }; },
    };
  });
  const menue = async (...namen) => { for (const n of namen) await seite.locator('button', { hasText: n }).first().click(); };
  const lux = async () => Number((await seite.locator('.sb-lux b').innerText()).replace(/[^\d]/g, ''));

  for (const name of plaene) {
    ort = name;
    console.log(name);
    const text = readFileSync(join(HIER, 'fixtures', `${name}.lightplan.json`), 'utf8');
    const soll = JSON.parse(readFileSync(join(HIER, 'fixtures', `${name}.soll.json`), 'utf8'));
    const plan = JSON.parse(text);
    await seite.setViewportSize(GROSS);
    await seite.goto(adresse);
    await seite.evaluate((t) => window.__bereit.push(t), text);
    await menue('File', 'Open project file…');
    await seite.waitForFunction(() => window.__bereit.length === 0);
    await seite.locator('.topbar', { hasText: plan.meta.name }).waitFor();

    await menue('File', 'Save as file…');
    await seite.waitForFunction(() => window.__gespeichert.length > 0);
    const gespeichert = JSON.parse(await seite.evaluate(() => window.__gespeichert.pop()));
    delete plan.meta.updatedAt;
    delete plan.schemaVersion; // VORLAEUFIG bis G1a in main ist
    enthalten(plan, gespeichert);
    console.log('  Oeffnen und Speichern: vollstaendig');

    // 2D: 40 Pixel je Meter, Nullpunkt 88 Pixel neben der Ecke (`viewRef` in PlanCanvas).
    const flaeche = await seite.locator('canvas').first().boundingBox();
    const zeige = (x, y) => seite.mouse.move(flaeche.x + 88 + x * 40, flaeche.y + 88 + y * 40, { steps: 2 });
    for (const punkt of soll.statuszeile) {
      await zeige(punkt.x, punkt.y);
      const ist = await lux();
      assert.ok(Math.abs(ist - punkt.lux) <= 1, `2D bei ${punkt.x}/${punkt.y}: ${ist} lx statt ${punkt.lux}`);
    }
    console.log(`  2D: ${soll.statuszeile.length} Punkte in der Statuszeile stimmen`);
    await seite.getByRole('button', { name: 'Heat-map (colour by illuminance)' }).first().click();
    await seite.mouse.move(2, 2);
    await bildPruefen(seite, `${name}-2d`);

    // 3D: durch die Kamera „Top“, die senkrecht ueber einem der Punkte haengt.
    const oben = plan.cameras.find((c) => c.id === 'top');
    const darunter = soll.statuszeile.find((p) => p.x === oben.x && p.y === oben.y);
    await seite.mouse.click(flaeche.x + 88 + oben.x * 40, flaeche.y + 88 + oben.y * 40);
    await menue('Look through this camera');
    await seite.locator('.loading-3d').waitFor({ state: 'detached' });
    await seite.mouse.move(2, 2);
    await bildPruefen(seite, `${name}-3d`);
    const raum = await seite.locator('canvas').first().boundingBox();
    await seite.mouse.move(raum.x + raum.width / 2, raum.y + raum.height / 2, { steps: 3 });
    const ist = await lux();
    assert.ok(Math.abs(ist - darunter.lux) <= Math.max(1, darunter.lux * 0.01), `3D bei ${oben.x}/${oben.y}: ${ist} lx statt ${darunter.lux}`);
    console.log(`  3D: ${ist} lx in der Bildmitte, wie in 2D`);

    // Render rechnet jeden Lichtkegel je Pixel. Ohne Grafikkarte dauert ein Bild
    // in voller Groesse Sekunden, und verglichen wird ohnehin verkleinert.
    await seite.setViewportSize({ width: 960, height: 540 });
    await seite.getByRole('button', { name: 'Render', exact: true }).click();
    await seite.mouse.move(2, 2);
    await bildPruefen(seite, `${name}-render`);
  }
  assert.equal(fehler.length, 0, 'Meldungen waehrend des Laufs');
  console.log(schreiben ? `Sollbilder geschrieben, Originale in ${ausgabe}` : '✓ Browserlauf: drei Plaene geoeffnet, gespeichert, gemessen und angesehen');
  if (!process.env.LP_BILDER && !schreiben) rmSync(arbeit, { recursive: true, force: true });
} catch (e) {
  console.error(`\nFEHLER bei ${ort}: ${e instanceof Error ? e.message : e}`);
  if (fehler.length) console.error(fehler.join('\n'));
  await umgebung.pages().at(-1)?.screenshot({ path: join(ausgabe, 'zuletzt.png') }).catch((f) => console.error(`kein letztes Bild: ${f.message}`));
  console.error(`Bilder: ${ausgabe}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
