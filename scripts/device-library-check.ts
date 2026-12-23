// ───────────────────────────────────────────────────────────────────────────
// Die Anbindung an die Geraetebibliothek (devices.zumpelars.de).
// Lauf: `npm run library:check`
//
// WARUM ES DAS GIBT (2026-09-25). Dieses Repo hat keine Vitest-Tests; die
// Waechter sind die einzige Absicherung. Die Anbindung hat vier Stellen, an
// denen sie still falsch werden kann, und keine davon sieht man am Bildschirm:
//
//   1. Das Facet-Format. Einreichen und Import muessen dasselbe Profil
//      ergeben — sonst verliert ein Profil auf dem Weg durch die Bibliothek
//      seine DMX-Modi oder seine Datenblatt-Belege, und niemand merkt es,
//      weil die Leuchte trotzdem in der Liste steht.
//   2. Die Profilpruefung. Sie muss fremde Profile abweisen, die der Planer
//      nicht rechnen kann, und darf keinen Eintrag des eigenen Katalogs
//      abweisen — sonst ist sie strenger als der Planer.
//   3. Der Abgleich. Inkrementell ueber `latestSeq`, `removed` entfernt,
//      Ungueltige werden gezaehlt statt still verworfen.
//   4. Der Offline-Vertrag (2026-09-28, `syncFrom` im gemeinsamen Client):
//      der Bestand aendert sich nur durch eine erfolgreiche Antwort, jeder
//      Server hat seinen eigenen Platz, Abmelden und Adresswechsel leeren
//      nichts, ein leerer neuer Server loescht nichts. Das wird am echten
//      Store gefahren, nicht am Quelltext gelesen.
//   5. Das Token. Es darf in keinem State, keinem Projekt und keiner
//      Log-Zeile stehen, und die Content-Security-Policy muss den Werks-Server
//      zulassen — sonst meldet der Release-Build „offline", obwohl er online ist.
//
// Der Client selbst (`src/core/deviceLibraryClient.ts`) ist eine Kopie aus
// larszu/av-device-library und wird dort gegen den echten Server getestet.
// Hier laeuft er gegen ein nachgebautes `fetch`: geprueft wird, was dieser
// Planer ihm uebergibt.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { fixtureLibrary } from '../src/core/fixtureLibrary.ts';
import { validateFixtureProfile } from '../src/core/fixtureProfile.ts';
import {
  CORE_CATEGORY, LIBRARY_ID_PREFIX, applySync, applySyncResult, applyUploadResults, cacheFor, connectSrcAllows,
  deviceToFixture, emptyCache, emptyUploadLog, errorKind, fixtureToProposal, fixtureToUploadItem, isDatasheetLink,
  leereAblage, normalizeServerUrl, planUpload, readCache, readCacheAblage, readUploadLog, uploadHash, uploadStatus,
  withCache, type LibraryErrorKind,
} from '../src/core/deviceLibrary.ts';
import { spawnSync } from 'node:child_process';
import {
  DEFAULT_DEVICE_LIBRARY_URL, LibraryError, UPLOAD_BATCH, propose, signIn, sync, syncFrom, upload, verifySecondFactor,
  type LibraryErrorCode, type SyncDevice, type SyncResponse,
} from '../src/core/deviceLibraryClient.ts';
import { libraryErrorText } from '../src/components/deviceLibraryText.ts';
import type { Fixture } from '../src/types.ts';

const wurzel = new URL('../', import.meta.url);
const lies = (p: string) => readFileSync(new URL(p, wurzel), 'utf8');
let n = 0;
const ok = (msg: string) => { n++; console.log(`  ✓ ${msg}`); };

// ── 1. Profilpruefung ───────────────────────────────────────────────────────
for (const f of fixtureLibrary) {
  const r = validateFixtureProfile(f);
  assert.ok(r.ok, `Katalog-Eintrag ${f.id} faellt durch die Profilpruefung: ${r.ok ? '' : r.problems.join('; ')}`);
}
ok(`alle ${fixtureLibrary.length} Katalog-Eintraege bestehen die Profilpruefung`);

// Datenblatt-Links im Katalog (2026-09-27 recherchiert, jeder Link abgerufen
// und das Modell darauf gelesen). Die Bibliothek nimmt einen Link als Beleg;
// ein Haendler- oder Spiegel-Link waere einer, der morgen auf ein anderes
// Produkt zeigt. Deshalb: nur Domains des Herstellers.
const HERSTELLER_DOMAINS: Record<string, string[]> = {
  'ETC': ['etcconnect.com'],
  'Robert Juliat': ['robertjuliat.com'],
  'ARRI': ['arri.com'],
  'Mole-Richardson': ['mole.com'],
  'Philips / ColorKinetics': ['colorkinetics.com'],
  'Robe': ['robe.cz'],
  'Martin / Harman': ['martin.com'],
  'Clay Paky': ['claypaky.it'],
  'GLP': ['glp.de'],
  'SGM': ['sgmlighting.com'],
  'Ayrton': ['ayrton.eu'],
  'Chauvet Professional': ['chauvetprofessional.com'],
  'Astera': ['astera-led.com'],
  'Elation': ['elationlighting.com'],
  'ADJ': ['adj.com'],
  // Cameo ist die Lichtmarke der Adam Hall GmbH; ausgelaufene Geraete stehen nur noch dort.
  'Cameo': ['cameolight.com', 'adamhall.com'],
  'Aputure': ['aputure.com'],
};
let belegt = 0;
for (const f of fixtureLibrary) {
  if (!f.datasheetUrl) continue;
  belegt++;
  assert.ok(isDatasheetLink(f.datasheetUrl) && f.datasheetUrl.startsWith('https://'), `${f.id}: kein https-Link`);
  const host = new URL(f.datasheetUrl).hostname;
  const erlaubt = HERSTELLER_DOMAINS[f.manufacturer] ?? [];
  assert.ok(erlaubt.some((d) => host === d || host.endsWith(`.${d}`)), `${f.id}: ${host} ist keine Domain von ${f.manufacturer}`);
}
assert.ok(belegt >= 74, `nur ${belegt} Katalog-Profile mit Datenblatt-Link — ist ein Beleg verloren gegangen?`);
ok(`${belegt} Katalog-Profile mit Datenblatt-Link, alle auf der Domain ihres Herstellers`);

// ─── DIE PRODUKTSEITE, NEBEN DEM DATENBLATT (2026-09-28) ────────────────────
//
// `manufacturerUrl` ist kein zweiter Versuch fuer dieselbe Sache. Das
// Datenblatt ist das PDF mit der Tabelle — daraus kommen die Zahlen. Die
// Produktseite ist das, was ein Mensch aufmacht, um zu sehen, ob es das Geraet
// noch gibt; und sie ist der Name, unter dem der KABEL-PLANER Belege fuehrt,
// damit ein Geraet ihn an der Grenze nicht verliert.
//
// GEPRUEFT WIRD DIESELBE REGEL WIE OBEN: die Adresse muss auf der Domain ihres
// Herstellers liegen. Ein Haendlerlink waere hier genauso wenig ein Beleg.
let seiten = 0;
for (const f of fixtureLibrary) {
  if (!f.manufacturerUrl) continue;
  seiten++;
  assert.ok(f.manufacturerUrl.startsWith('https://'), `${f.id}: kein https-Link`);
  const host = new URL(f.manufacturerUrl).hostname;
  const erlaubt = HERSTELLER_DOMAINS[f.manufacturer] ?? [];
  assert.ok(
    erlaubt.some((d) => host === d || host.endsWith(`.${d}`)),
    `${f.id}: ${host} ist keine Domain von ${f.manufacturer}`,
  );
}
assert.ok(seiten >= 48, `nur ${seiten} Katalog-Profile mit Produktseite — ist ein Beleg verloren gegangen?`);
ok(`${seiten} Katalog-Profile mit Produktseite, alle auf der Domain ihres Herstellers`);

// ─── WER GAR NICHTS TRAEGT, UND WARUM ──────────────────────────────────────
//
// Die Zahl allein saehe aus wie Nachlaessigkeit. Sie ist keine: sieben
// Eintraege sind generische Bauformen ohne Hersteller, drei sind Geraete,
// deren Produktseite es nicht mehr gibt. Nachgesehen am 2026-09-28, jede
// einzeln aufgerufen:
//
//   Cameo OPUS H5          cameolight.com fuehrt nur noch das Zubehoer
//                          (Einsatz, Case, Leuchtmittel); die Seite des
//                          Geraets gibt 404.
//   Clay Paky Mythos 2     weder im Produktkatalog noch in der Download-Liste;
//                          abgekuendigt.
//   Chauvet Rogue R2 Spot  abgekuendigt; `/products/rogue-r2-spot/` leitet auf
//                          eine VIDEO-Seite um, heute gibt es „R2E Spot" und
//                          „R2X Spot". Das Handbuch Rev. 4 von 2014 liegt nur
//                          noch bei Haendlern; die Werte daraus stehen mit
//                          Quelle in `specSource`, ein Link waere keiner auf
//                          der Domain des Herstellers.
//
// Ein Verweis auf eine Videoseite oder auf das Handbuch eines anderen Modells
// waere ein Beleg, der keiner ist.
const OHNE_BELEG = [
  'cameo-opus-h5',
  'chauvet-rogue-r2-spot',
  'claypaky-mythos2',
  'fresnel-1kw',
  'fresnel-2kw',
  'generic-led-par-54x3',
  'par56-mfl',
  'par64-cp60-wfl',
  'par64-cp61-mfl',
  'par64-cp62-nsp',
];
const ohne = fixtureLibrary
  .filter((f) => !f.datasheetUrl && !f.manufacturerUrl)
  .map((f) => f.id)
  .sort();
assert.deepEqual(
  ohne,
  [...OHNE_BELEG].sort(),
  `Die Liste der Eintraege ohne jeden Beleg hat sich geaendert: ${ohne.join(', ')}. ` +
    'Wer einen nachtraegt, streicht ihn oben; wer einen neuen anlegt, schreibt dazu, warum er keinen hat.',
);
ok(`${ohne.length} Eintraege ohne jeden Beleg — sieben generische Bauformen, drei ohne Produktseite`);

// Eine LEERE Adresse zaehlt in jeder Auswertung als „vorhanden" und ist doch
// keine. Lieber gar kein Feld.
for (const f of fixtureLibrary) {
  if (f.datasheetUrl !== undefined) assert.ok(f.datasheetUrl.trim().length > 0, `${f.id}: leerer datasheetUrl`);
  if (f.manufacturerUrl !== undefined) assert.ok(f.manufacturerUrl.trim().length > 0, `${f.id}: leerer manufacturerUrl`);
}
ok('keine leere Adresse');

const MUSTER: Fixture = {
  id: 'custom-1727000000000',
  name: 'MegaPointe',
  manufacturer: 'Robe',
  category: 'moving-spot',
  wattage: 470,
  lumens: 11000,
  beamAngle: 1.8,
  fieldAngle: 42,
  beamShape: 'circular',
  beamRatioWH: 1,
  lensType: 'zoom',
  zoomRange: [1.8, 42],
  colorTemp: 7500,
  weight: 22,
  mountType: 'yoke',
  dmxModes: [
    { id: 'm1', name: 'Mode 1', channels: 34, origin: 'device', evidence: 'Datenblatt S. 4' },
    { id: 'm2', name: 'Mode 2', channels: 39, origin: 'gdtf' },
  ],
  specSource: { wattage: { value: '470', source: '„Power consumption: 470 W"' } },
  datasheetUrl: 'https://www.robe.cz/megapointe/datasheet.pdf',
};
assert.ok(validateFixtureProfile(MUSTER).ok);

const abgewiesen = (patch: Record<string, unknown>, feld: string) => {
  const r = validateFixtureProfile({ ...MUSTER, ...patch });
  assert.ok(!r.ok && r.problems.some((p) => p.startsWith(feld)), `${feld} haette abgewiesen werden muessen`);
};
abgewiesen({ beamAngle: undefined }, 'beamAngle');
abgewiesen({ beamAngle: Number.NaN }, 'beamAngle');
abgewiesen({ category: 'laser' }, 'category');
abgewiesen({ dmxModes: [{ id: 'm1', name: 'x', channels: 0, origin: 'device' }] }, 'dmxModes[0].channels');
abgewiesen({ dmxModes: [{ id: 'a', name: 'x', channels: 8, origin: 'device' }, { id: 'a', name: 'y', channels: 9, origin: 'device' }] }, 'dmxModes[1].id');
abgewiesen({ dmxModes: [{ id: 'a', name: 'x', channels: 8, origin: 'guess' }] }, 'dmxModes[0].origin');
abgewiesen({ specSource: { wattage: '470' } }, 'specSource');
abgewiesen({ zoomRange: [42, 1.8] }, 'zoomRange');
assert.ok(!validateFixtureProfile(null).ok);
ok('fremde Profile ohne Streuwinkel, mit 0-Kanal-Modus, doppelter Modus-Id, fremder Herkunft oder kaputtem Beleg werden abgewiesen');

// ── 2. Facet-Format: Einreichen und Import ergeben dasselbe Profil ──────────
const { core, facet } = fixtureToProposal(MUSTER, '  https://www.robe.cz/megapointe/datasheet.pdf ');
assert.equal('id' in facet, false, 'die lokale Id darf nicht mitgehen');
assert.deepEqual(core, {
  manufacturer: 'Robe', model: 'MegaPointe', category: CORE_CATEGORY,
  sourceUrl: 'https://www.robe.cz/megapointe/datasheet.pdf', powerWatts: 470, weightKg: 22,
});
// Dieselbe Stelle, die der Bibliotheks-Test liest: `dmxModes[0].channels`.
assert.equal((facet.dmxModes ?? [])[0].channels, 34);

const geraet = (slug: string, seq: number, over: Partial<SyncDevice> = {}): SyncDevice => ({
  slug, version: 1, seq, removed: false, status: 'unconfirmed', confirmations: 0,
  core: { ...core }, facet: JSON.parse(JSON.stringify(facet)) as Record<string, unknown>,
  ...over,
});
const zurueck = deviceToFixture(geraet('robe-megapointe', 1));
assert.ok(zurueck.ok);
assert.deepEqual(zurueck.fixture, { ...MUSTER, id: `${LIBRARY_ID_PREFIX}robe-megapointe` });
ok('Rundlauf Profil → Vorschlag → Abgleich → Profil verlustfrei (dmxModes mit Herkunft, specSource), Id wird devlib:<slug>');

const kernGewinnt = deviceToFixture(geraet('x', 1, { core: { ...core, model: 'MegaPointe (2019)' } }));
assert.ok(kernGewinnt.ok && kernGewinnt.fixture.name === 'MegaPointe (2019)');
const { wattage: _w, weight: _g, ...ohneLeistung } = facet;
const ausKern = deviceToFixture(geraet('y', 1, { facet: ohneLeistung as Record<string, unknown> }));
assert.ok(ausKern.ok && ausKern.fixture.wattage === 470 && ausKern.fixture.weight === 22);
ok('Name/Hersteller aus dem Kern; Leistung/Gewicht nur ersatzweise aus dem Kern');

assert.ok(isDatasheetLink('https://example.com/a.pdf'));
assert.ok(!isDatasheetLink('Datenblatt S. 4'));
assert.ok(!isDatasheetLink('ftp://example.com/a.pdf'));
ok('Datenblatt-Link: nur http(s)-Adressen');

// ── 3. Abgleich ─────────────────────────────────────────────────────────────
const S = DEFAULT_DEVICE_LIBRARY_URL;
const antwort = (latestSeq: number, devices: SyncDevice[]): SyncResponse =>
  ({ format: 'avplan-device-sync', version: 1, planner: 'light', latestSeq, devices });
const jetzt = new Date('2026-09-25T10:00:00Z');

const kaputt = geraet('kaputt', 3, { facet: { ...facet, beamAngle: 'weit' } as Record<string, unknown> });
let r = applySync(emptyCache(S), antwort(3, [geraet('a', 1), geraet('b', 2), kaputt]), 0, jetzt);
assert.equal(r.cache.latestSeq, 3);
assert.deepEqual([r.added, r.updated, r.removed, r.invalid], [2, 0, 0, 1]);
assert.equal(r.cache.entries.length, 2);
assert.equal(r.cache.invalid[0].slug, 'kaputt');
assert.ok(r.cache.invalid[0].problems.some((p) => p.startsWith('beamAngle')));

r = applySync(r.cache, antwort(6, [
  geraet('a', 4, { version: 2, status: 'confirmed', confirmations: 3 }),
  geraet('b', 5, { removed: true, facet: null }),
  geraet('kaputt', 6),
]), 3, jetzt);
assert.equal(r.cache.latestSeq, 6);
assert.deepEqual([r.added, r.updated, r.removed, r.invalid], [1, 1, 1, 0]);
assert.deepEqual(r.cache.entries.map((e) => e.slug).sort(), ['a', 'kaputt']);
assert.equal(r.cache.entries.find((e) => e.slug === 'a')?.confirmations, 3);

// Eine neue, ungueltige Fassung nimmt die alte gueltige mit.
r = applySync(r.cache, antwort(7, [{ ...kaputt, seq: 7, version: 2 }]), 6, jetzt);
assert.deepEqual(r.cache.entries.map((e) => e.slug), ['a']);
assert.equal(r.invalid, 1);

// Vollabgleich beginnt leer; latestSeq faellt nie zurueck.
const voll = applySync(r.cache, antwort(7, [geraet('c', 7)]), 0, jetzt);
assert.deepEqual(voll.cache.entries.map((e) => e.slug), ['c']);
assert.equal(voll.cache.invalid.length, 0);
assert.equal(applySync(voll.cache, antwort(2, []), 7, jetzt).cache.latestSeq, 7);
assert.throws(() => applySync(emptyCache(S), { ...antwort(1, []), planner: 'cable' }, 0, jetzt));
ok('Abgleich: inkrementell ueber latestSeq, removed entfernt, Ungueltige gezaehlt, Vollabgleich beginnt leer');

assert.ok(readCache(JSON.parse(JSON.stringify(voll.cache)), S));
assert.equal(readCache(JSON.parse(JSON.stringify(voll.cache)), 'https://andere.example'), null);
assert.equal(readCache({ format: 'x' }, S), null);
ok('Cache gehoert zu genau einem Server');

// ── 3b. Ein Platz je Server, Ergebnis von syncFrom ──────────────────────────
const A = 'https://andere.example';
const altBestand = JSON.parse(JSON.stringify(voll.cache));
let ablage = readCacheAblage(altBestand);
assert.deepEqual(Object.keys(ablage.byServer), [S], 'alter Einzelbestand wird zum Platz seines Servers');
assert.deepEqual(cacheFor(ablage, S).entries.map((e) => e.slug), ['c']);
assert.equal(cacheFor(ablage, A).entries.length, 0);
ablage = withCache(ablage, applySync(emptyCache(A), antwort(1, [geraet('x', 1)]), 0, jetzt).cache);
assert.deepEqual(cacheFor(ablage, S).entries.map((e) => e.slug), ['c'], 'ein anderer Server ueberschreibt den Platz nicht');
const gelesen = readCacheAblage(JSON.parse(JSON.stringify(ablage)));
assert.deepEqual(Object.keys(gelesen.byServer).sort(), [S, A].sort());
// Ein Platz unter falschem Schluessel oder kaputt faellt weg, die anderen bleiben.
const gemischt = { ...gelesen, byServer: { ...gelesen.byServer, 'https://falsch.example': gelesen.byServer[S], [A]: { format: 'x' } } };
assert.deepEqual(Object.keys(readCacheAblage(JSON.parse(JSON.stringify(gemischt))).byServer), [S]);
assert.deepEqual(readCacheAblage(null), leereAblage());
ok('Bestand: ein Platz je Server, alter Einzelbestand migriert ohne Verlust, kaputte Plaetze fallen einzeln weg');

const bestand = voll.cache; // ['c'], latestSeq 7
const ersetzt = applySyncResult(bestand, { reset: true, response: antwort(3, [geraet('d', 3)]) }, 7, jetzt);
assert.deepEqual(ersetzt.cache.entries.map((e) => e.slug), ['d'], 'reset ersetzt den Bestand');
assert.equal(ersetzt.cache.latestSeq, 3, 'nach reset gilt der latestSeq des neuen Servers');
const delta = applySyncResult(bestand, { reset: false, response: antwort(8, [geraet('d', 8)]) }, 7, jetzt);
assert.deepEqual(delta.cache.entries.map((e) => e.slug).sort(), ['c', 'd'], 'ohne reset ist die Antwort ein Delta');
const leerVoll = () => applySyncResult(bestand, { reset: false, response: antwort(0, []) }, 0, jetzt);
assert.throws(leerVoll, (e) => errorKind(e) === 'server-empty', 'ein leerer Vollabgleich darf den Bestand nicht leeren');
assert.equal(applySyncResult(emptyCache(S), { reset: false, response: antwort(0, []) }, 0, jetzt).cache.entries.length, 0);
assert.equal(errorKind(new LibraryError('offline')), 'offline');
assert.equal(errorKind(new Error('x')), 'server');
ok('syncFrom-Ergebnis: reset ersetzt, sonst Delta; leerer Vollabgleich bei vorhandenem Bestand ist server-empty');

// ── 4. Server-Adresse und Content-Security-Policy ───────────────────────────
assert.equal(DEFAULT_DEVICE_LIBRARY_URL, 'https://devices.zumpelars.de');
assert.deepEqual(normalizeServerUrl(' https://devices.zumpelars.de/ '), { ok: true, url: 'https://devices.zumpelars.de' });
assert.deepEqual(normalizeServerUrl('http://devices.zumpelars.de'), { ok: false, reason: 'insecure' });
assert.deepEqual(normalizeServerUrl('http://127.0.0.1:4190'), { ok: true, url: 'http://127.0.0.1:4190' });
assert.deepEqual(normalizeServerUrl('devices'), { ok: false, reason: 'invalid' });
ok('Server-Adresse: https Pflicht, http nur lokal');

const csp = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(lies('index.html'))?.[1];
assert.ok(csp, 'index.html hat keine <meta>-CSP');
assert.ok(connectSrcAllows(csp, DEFAULT_DEVICE_LIBRARY_URL, 'file://'), 'die CSP laesst den Werks-Server nicht zu');
assert.ok(!connectSrcAllows(csp, 'https://evil.example', 'file://'));
assert.ok(connectSrcAllows("connect-src 'self'", 'http://localhost:4183/x', 'http://localhost:4183'));
assert.ok(connectSrcAllows('connect-src https://*.example.com', 'https://a.example.com', 'x'));
assert.ok(!connectSrcAllows('connect-src https://*.example.com', 'https://example.com', 'x'));
ok('CSP in index.html laesst https://devices.zumpelars.de zu, fremde Server nicht');

// ── 5. Der Client, wie dieser Planer ihn aufruft ────────────────────────────
type Aufruf = { url: string; init: RequestInit };
const aufrufe: Aufruf[] = [];
const antworten: Response[] = [];
globalThis.fetch = (async (url: string, init: RequestInit) => {
  aufrufe.push({ url, init });
  return antworten.shift()!;
}) as typeof fetch;

antworten.push(new Response(JSON.stringify({ twoFactorRedirect: true }), { status: 200, headers: { 'x-auth-challenge': 'chal-1' } }));
const erst = await signIn(S, 'lars', 'geheim');
assert.deepEqual(erst, { kind: 'second-factor', challenge: 'chal-1' });
assert.ok(aufrufe[0].url.endsWith('/api/auth/sign-in/username'));
assert.equal(aufrufe[0].init.credentials, 'omit');

antworten.push(new Response(JSON.stringify({ user: { id: 'u1', email: 'l@x.de', username: 'lars', emailVerified: true } }), { status: 200, headers: { 'set-auth-token': 'tok-1' } }));
const zweit = await verifySecondFactor(S, 'chal-1', '123 456');
assert.equal(zweit.kind, 'ok');
assert.equal((aufrufe[1].init.headers as Record<string, string>)['x-auth-challenge'], 'chal-1');

antworten.push(new Response(JSON.stringify(antwort(0, [])), { status: 200 }));
await sync(S, 'tok-1', 'light', 5);
assert.equal(aufrufe[2].url, `${S}/api/sync?planner=light&after=5`);
assert.equal((aufrufe[2].init.headers as Record<string, string>).authorization, 'Bearer tok-1');
ok('Client: 2FA ueber x-auth-challenge, ohne Cookies, Abgleich mit planner=light&after=<seq>');

aufrufe.length = 0;
antworten.push(new Response(JSON.stringify(antwort(9, [geraet('a', 9)])), { status: 200 }));
assert.equal((await syncFrom(S, 'tok-1', 'light', 5)).reset, false);
antworten.push(
  new Response(JSON.stringify(antwort(2, [])), { status: 200 }),
  new Response(JSON.stringify(antwort(2, [geraet('a', 1), geraet('b', 2)])), { status: 200 }),
);
const neu = await syncFrom(S, 'tok-1', 'light', 5);
assert.ok(neu.reset && neu.response.devices.length === 2);
assert.ok(aufrufe[2].url.endsWith('after=0'), 'kleinerer latestSeq: alles neu holen');
antworten.push(
  new Response(JSON.stringify(antwort(0, [])), { status: 200 }),
  new Response(JSON.stringify(antwort(0, [])), { status: 200 }),
);
await assert.rejects(syncFrom(S, 'tok-1', 'light', 5), (e) => errorKind(e) === 'server-empty');
ok('Client: syncFrom holt bei kleinerem latestSeq alles neu (reset) und meldet einen leeren Server als Fehler');

// Die Bibliotheks-Routen antworten mit klein geschriebenen Codes (Better Auth
// mit grossen). Jeder Fall muss beim richtigen Code ankommen — ein
// `guidelines-outdated` als „wrong-credentials" gelesen, und der Planer
// meldet den Nutzer ab, statt ihn zur Website zu schicken.
const fehlerCode = async (status: number, body: unknown): Promise<LibraryErrorCode> => {
  antworten.push(new Response(JSON.stringify(body), { status }));
  try {
    await propose(S, 'tok-1', 'light', core, facet as unknown as Record<string, unknown>);
  } catch (e) {
    assert.ok(e instanceof LibraryError);
    return e.code;
  }
  throw new Error('propose haette scheitern muessen');
};
assert.equal(await fehlerCode(409, { error: 'exists' }), 'exists');
assert.equal(await fehlerCode(403, { error: 'guidelines-outdated' }), 'guidelines-outdated');
assert.equal(await fehlerCode(403, { error: 'email-not-verified' }), 'email-not-verified');
assert.equal(await fehlerCode(401, { error: 'not-signed-in' }), 'not-signed-in');
const alleCodes: LibraryErrorKind[] = [
  'wrong-credentials', 'email-not-verified', 'guidelines-outdated', 'exists', 'wrong-code',
  'rate-limited', 'not-signed-in', 'offline', 'server', 'server-empty',
];
const texte = alleCodes.map((c) => libraryErrorText((_k, en) => en, c));
assert.equal(new Set(texte).size, alleCodes.length, 'jeder Fehlercode braucht einen eigenen Text');
assert.ok(/last sync stay available/.test(libraryErrorText((_k, en) => en, 'offline')), 'offline: der letzte Stand bleibt nutzbar');
assert.ok(/were kept/.test(libraryErrorText((_k, en) => en, 'server-empty')), 'server-empty: die eigenen Geraete wurden behalten');
assert.ok(/\/guidelines`/.test(lies('src/components/DeviceLibraryError.tsx')), 'guidelines-outdated ohne Link auf <server>/guidelines');
const store0 = lies('src/store/deviceLibraryStore.ts');
assert.ok(!/guidelines-outdated'\)\s*await forgetSession/.test(store0), 'geaenderte Richtlinien sind kein Grund zum Abmelden');
ok('Fehlercodes: exists (409), guidelines-outdated mit Link, klein geschriebene Codes, jeder Code mit eigenem Text');

// ── 5b. Hochladen eigener Profile ───────────────────────────────────────────
//
// Der teure Fehler hier ist nicht ein fehlgeschlagener Upload, sondern einer,
// der bei jedem Start wiederholt wird (unveraendert → der Server sagt
// wieder dasselbe) oder einer, der eine Aenderung NICHT hochlaedt, weil der
// Fingerabdruck an der Feldreihenfolge haengt statt am Inhalt.
const eigen: Fixture = { ...MUSTER, id: 'custom-1' };
const ohneLinkF: Fixture = { ...MUSTER, id: 'custom-2', datasheetUrl: undefined };
const ausBibliothek: Fixture = { ...MUSTER, id: `${LIBRARY_ID_PREFIX}robe-megapointe` };
const item = fixtureToUploadItem(eigen);
assert.ok(item && item.localId === 'custom-1' && item.core.sourceUrl === MUSTER.datasheetUrl && !('id' in item.facet));
assert.equal(fixtureToUploadItem(ohneLinkF), null);
assert.equal(fixtureToUploadItem({ ...MUSTER, datasheetUrl: 'Datenblatt S. 4' }), null);

const umgestellt = { core: { ...item.core }, facet: Object.fromEntries(Object.entries(item.facet).reverse()) };
assert.equal(uploadHash(umgestellt), uploadHash(item), 'Fingerabdruck haengt an der Feldreihenfolge');
assert.notEqual(uploadHash(fixtureToUploadItem({ ...eigen, beamAngle: 2 })!), uploadHash(item));

let log = emptyUploadLog(S);
const plan = planUpload([eigen, ohneLinkF, ausBibliothek], log);
assert.deepEqual(plan.items.map((i) => i.localId), ['custom-1'], 'nur eigene Profile mit Link gehen hoch');
assert.deepEqual(plan.needsSource, ['custom-2']);
assert.equal(uploadStatus(eigen, log), 'new');
log = applyUploadResults(log, plan, [{ localId: 'custom-1', state: 'created', slug: 'robe-megapointe' }], jetzt);
assert.equal(log.items['custom-1'].state, 'created');
assert.equal(log.items['custom-2'].state, 'needs-source');
assert.equal(uploadStatus(ohneLinkF, log), 'needs-source');
assert.equal(planUpload([eigen], log).items.length, 0, 'unveraendert darf nicht erneut hochgehen');
assert.equal(planUpload([eigen], log, true).items.length, 1, 'ausdruecklich angefordert geht es trotzdem');
const geaendert = { ...eigen, weight: 23 };
assert.equal(uploadStatus(geaendert, log), 'changed');
assert.equal(planUpload([geaendert], log).items.length, 1, 'eine Aenderung muss hochgehen');

log = applyUploadResults(log, planUpload([geaendert], log), [{ localId: 'custom-1', state: 'blocked', findings: [{ kind: 'no-source', blocking: true }] }], jetzt);
assert.deepEqual(log.items['custom-1'].findings, ['no-source']);
assert.equal(log.items['custom-1'].slug, 'robe-megapointe', 'der Slug geht bei einem spaeteren Ergebnis nicht verloren');
assert.equal(planUpload([geaendert], log).items.length, 0, 'blocked mit gleichem Inhalt wird nicht wiederholt');
log = applyUploadResults(log, planUpload([geaendert], log, true), [], jetzt);
assert.equal(log.items['custom-1'].state, 'error', 'ein Eintrag ohne Ergebnis ist ein Fehler, kein Erfolg');
assert.equal(planUpload([geaendert], log).items.length, 1, 'nach einem Fehler wird es erneut versucht');
// Moderationsstand: unveraendert, aber `pending` geht beim automatischen
// Lauf mit; sobald `approved` gemeldet ist, nicht mehr.
{
  let m = emptyUploadLog(S);
  const p0 = planUpload([eigen], m);
  m = applyUploadResults(m, p0, [{ localId: 'custom-1', state: 'created', moderation: 'pending', slug: 's' }], jetzt);
  assert.equal(uploadStatus(eigen, m), 'awaiting');
  const p1 = planUpload([eigen], m);
  assert.equal(p1.items.length, 1, 'pending muss beim naechsten Lauf mitgehen, sonst erfaehrt der Planer die Freigabe nie');
  m = applyUploadResults(m, p1, [{ localId: 'custom-1', state: 'in-sync', moderation: 'approved', slug: 's' }], jetzt);
  assert.equal(uploadStatus(eigen, m), 'approved');
  assert.equal(planUpload([eigen], m).items.length, 0, 'approved und unveraendert geht nicht erneut');
  m = applyUploadResults(m, planUpload([eigen], m, true), [{ localId: 'custom-1', state: 'blocked', findings: [] }], jetzt);
  assert.equal(uploadStatus(eigen, m), 'blocked', 'blocked darf nicht als live erscheinen');
}
ok('Moderation: pending geht erneut mit, approved nicht; Anzeige folgt dem Moderationsstand');
assert.ok(readUploadLog(JSON.parse(JSON.stringify(log)), S));
assert.equal(readUploadLog(JSON.parse(JSON.stringify(log)), 'https://andere.example'), null);
ok('Hochladen: nur eigene Profile mit Datenblatt-Link, Fingerabdruck unabhaengig von der Feldreihenfolge, unveraendert/blocked nicht wiederholt, Fehler erneut, Protokoll je Server');

aufrufe.length = 0;
const viele = Array.from({ length: UPLOAD_BATCH + 50 }, (_, i) => ({ ...item, localId: `c${i}` }));
antworten.push(
  new Response(JSON.stringify({ planner: 'light', results: viele.slice(0, UPLOAD_BATCH).map((x) => ({ localId: x.localId, state: 'created' })) }), { status: 200 }),
  new Response(JSON.stringify({ planner: 'light', results: viele.slice(UPLOAD_BATCH).map((x) => ({ localId: x.localId, state: 'in-sync' })) }), { status: 200 }),
);
const erg = await upload(S, 'tok-1', 'light', viele);
assert.equal(aufrufe.length, 2);
assert.ok(aufrufe[0].url.endsWith('/api/upload'));
const koerper = JSON.parse(String(aufrufe[0].init.body)) as { planner: string; items: unknown[] };
assert.equal(koerper.planner, 'light');
assert.equal(koerper.items.length, UPLOAD_BATCH);
assert.equal(erg.length, viele.length);
ok(`Client: upload teilt in Stapel zu ${UPLOAD_BATCH}, planner=light`);

const ohneKommentar = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
// Verdrahtung: erst hoch, dann runter; automatisch ist die Vorgabe; die App
// meldet ihre eigenen Profile und reicht den Schluesselbund des Hosts durch.
const storeSrc = ohneKommentar(lies('src/store/deviceLibraryStore.ts'));
const syncAll = /syncAll: async[\s\S]*?\n {4}\},/.exec(storeSrc)?.[0] ?? '';
assert.ok(syncAll.indexOf('uploadNow') >= 0 && syncAll.indexOf('uploadNow') < syncAll.indexOf('syncNow'), 'Abgleich: erst hoch, dann runter');
assert.ok(/getItem\(AUTO_KEY\) !== 'off'/.test(storeSrc), 'automatisches Hochladen ist Vorgabe AN');
assert.ok(/UPLOAD_DEBOUNCE_MS\)/.test(storeSrc), 'Hochladen nach Aenderung ist entprellt');
const app = ohneKommentar(lies('src/App.tsx'));
assert.ok(/setLocalFixtures\(customFixtures\)/.test(app), 'App meldet die eigenen Profile nicht');
assert.ok(/init\(host\.deviceLibraryToken\)/.test(app), 'App reicht den Token-Speicher des Hosts nicht durch');
assert.ok(/deviceLibraryToken\?:/.test(lies('src/integration/hostAdapter.ts')));
ok('Verdrahtung: syncAll laedt erst hoch, Auto-Upload Vorgabe AN und entprellt, App meldet Profile, Host-Schluesselbund');

// Katalog-Veroeffentlichung: ohne Schluessel nur Liste und Erfolg; der
// Workflow faehrt sie auf main und von Hand, und nur mit Secret.
const pub = spawnSync(process.execPath, ['--experimental-strip-types', '--import', './scripts/register-ts-ext.mjs', 'scripts/library-publish.ts'], {
  cwd: new URL('.', wurzel).pathname, env: { ...process.env, DEVICE_LIBRARY_KEY: '' }, encoding: 'utf8',
});
assert.equal(pub.status, 0, `library:publish ohne Schluessel scheitert: ${pub.stderr}`);
assert.ok(pub.stdout.includes(`Katalog: ${fixtureLibrary.length} Profile`));
const wf = lies('.github/workflows/library-publish.yml');
assert.ok(/workflow_dispatch/.test(wf) && /branches: \[main\]/.test(wf) && /paths:/.test(wf), 'library-publish.yml: Ausloeser');
assert.ok(/secrets\.DEVICE_LIBRARY_KEY/.test(wf) && /library:publish/.test(wf), 'library-publish.yml: Secret und Lauf');
ok('Katalog: library:publish ohne Schluessel = Liste + Erfolg; Workflow auf main (Pfadfilter) und von Hand');

// ── 6. Wo das Token NICHT stehen darf ───────────────────────────────────────
const store = lies('src/store/deviceLibraryStore.ts');
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
for (const datei of [
  'src/store/deviceLibraryStore.ts', 'src/core/deviceLibrary.ts', 'src/components/DeviceLibrarySettings.tsx',
  'src/components/DeviceLibraryUploadDialog.tsx', 'electron/main.cjs', 'electron/preload.cjs',
]) {
  assert.ok(!/console\.\w+\(/.test(code(lies(datei))), `${datei}: keine Log-Zeile in der Anbindung (Token-Gefahr)`);
}
const tokenImState = /(?<![.\w])set\(\{[^}]*\btoken\b/;
// Gegenprobe: ein Muster, das seinen eigenen Defekt nicht findet, prueft nichts.
assert.ok(tokenImState.test("set({ session: 'signed-in', token })") && !tokenImState.test('tokenStore.set({ token })'));
assert.ok(!tokenImState.test(code(store)), 'das Token darf nicht in den zustand-State');
assert.ok(!/\btoken\b/i.test(code(lies('src/types.ts'))), 'ProjectData/Fixture duerfen kein Token-Feld tragen');
const main = code(lies('electron/main.cjs'));
assert.ok(/safeStorage\.encryptString/.test(main) && /preload\.cjs/.test(main), 'Electron: safeStorage + Preload');
const preload = code(lies('electron/preload.cjs'));
assert.ok(!/exposeInMainWorld\([^)]*ipcRenderer\s*[,)]/.test(preload), 'ipcRenderer selbst darf nicht in den Renderer');
ok('Token: nicht im State, nicht im Projekt, nicht im Log; Electron verschluesselt mit safeStorage');

// ── 7. Der Offline-Vertrag am echten Store ─────────────────────────────────
//
// Nicht am Quelltext gelesen, sondern gefahren: ein Speicher im Arbeitsspeicher,
// ein nachgebautes `fetch`, und dann jede Lage, in der ein Planner frueher
// seinen Bestand verlor.
{
  const speicher = new Map<string, string>();
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => speicher.get(k) ?? null,
    setItem: (k: string, v: string) => { speicher.set(k, String(v)); },
    removeItem: (k: string) => { speicher.delete(k); },
    clear: () => speicher.clear(),
    key: () => null,
    get length() { return speicher.size; },
  } as Storage;
  const CACHE_KEY = 'light-planner:device-library-cache';
  // Der Stand vor dieser Aenderung: ein einzelner Bestand, kein Platz je Server.
  speicher.set(CACHE_KEY, JSON.stringify(voll.cache));

  let aufSync: (url: string) => Response = () => { throw new TypeError('offline'); };
  globalThis.fetch = (async (url: string) => {
    if (url.includes('/api/sync')) return aufSync(url);
    if (url.includes('/api/auth/sign-in')) {
      return new Response(JSON.stringify({ user: { id: 'u1', email: 'l@x.de', username: 'lars', emailVerified: true } }), { status: 200, headers: { 'set-auth-token': 'tok-s' } });
    }
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  const { useDeviceLibrary } = await import('../src/store/deviceLibraryStore.ts');
  const st = () => useDeviceLibrary.getState();
  const slugs = () => st().cache.entries.map((e) => e.slug).sort();
  const ruhe = () => new Promise((res) => setTimeout(res, 20));
  const platz = (server: string) => readCacheAblage(JSON.parse(speicher.get(CACHE_KEY) ?? 'null')).byServer[server];

  assert.deepEqual(slugs(), ['c'], 'alter Einzelbestand muss nach dem Update noch da sein');
  ok('Store: alter Einzelbestand wird beim Start als Platz seines Servers gelesen');

  // Anmelden stoesst einen Abgleich an — offline.
  await st().signIn('lars', 'pw');
  await ruhe();
  assert.equal(st().syncError, 'offline');
  assert.deepEqual(slugs(), ['c'], 'offline: der Bestand bleibt');

  aufSync = () => new Response(JSON.stringify({ error: 'boom' }), { status: 500 });
  await st().syncNow();
  assert.equal(st().syncError, 'server');
  assert.deepEqual(slugs(), ['c'], 'Serverfehler: der Bestand bleibt');

  aufSync = () => new Response(JSON.stringify(antwort(0, [])), { status: 200 });
  await st().syncNow();
  assert.equal(st().syncError, 'server-empty');
  assert.deepEqual(slugs(), ['c'], 'leerer neuer Server: der Bestand bleibt');
  await st().syncNow(true);
  assert.equal(st().syncError, 'server-empty', 'auch „Alles neu laden" leert nicht an einem leeren Server');
  assert.deepEqual(slugs(), ['c']);
  ok('Store: offline, Serverfehler und leerer Server lassen den Bestand stehen');

  aufSync = (url) => new Response(JSON.stringify(url.endsWith('after=0') ? antwort(3, [geraet('d', 3)]) : antwort(3, [])), { status: 200 });
  await st().syncNow();
  assert.equal(st().syncError, null);
  assert.deepEqual(slugs(), ['d'], 'reset ersetzt den Bestand');
  assert.equal(st().cache.latestSeq, 3);
  assert.deepEqual(platz(S)?.entries.map((e) => e.slug), ['d']);
  ok('Store: kleinerer latestSeq -> reset ersetzt den Bestand und speichert ihn');

  aufSync = () => new Response(JSON.stringify({ error: 'not-signed-in' }), { status: 401 });
  await st().syncNow();
  assert.equal(st().session, 'signed-out');
  assert.deepEqual(slugs(), ['d'], 'abgelaufene Anmeldung: der Bestand bleibt');
  await st().signIn('lars', 'pw');
  await ruhe();
  await st().signOut();
  assert.equal(st().session, 'signed-out');
  assert.deepEqual(slugs(), ['d'], 'Abmelden leert den Bestand nicht');
  assert.deepEqual(platz(S)?.entries.map((e) => e.slug), ['d']);
  ok('Store: abgelaufene Anmeldung und Abmelden lassen den Bestand stehen');

  await st().setServer(A);
  assert.equal(st().cache.entries.length, 0, 'ein neuer Server beginnt mit seinem eigenen (leeren) Platz');
  assert.deepEqual(platz(S)?.entries.map((e) => e.slug), ['d'], 'der Platz des alten Servers bleibt');
  aufSync = () => new Response(JSON.stringify(antwort(1, [geraet('x', 1)])), { status: 200 });
  await st().signIn('lars', 'pw');
  await ruhe();
  assert.deepEqual(slugs(), ['x']);
  await st().setServer(S);
  assert.deepEqual(slugs(), ['d'], 'zurueckgewechselt: der alte Bestand ist wieder da');
  await st().setServer(A);
  assert.deepEqual(slugs(), ['x'], 'und der des anderen Servers auch');
  ok('Store: Adresswechsel loescht keinen Bestand, Zurueckwechseln stellt ihn wieder her');
}

console.log(`\nGeraetebibliothek: ${n} Zusagen gehalten.`);
