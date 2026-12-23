// ───────────────────────────────────────────────────────────────────────────
// Updates nur nach Zustimmung (#196).
//
// Gefahren wird der echte Dienst (`electron/updater.cjs`) gegen einen
// nachgebauten electron-updater. Geprueft wird, was der Nutzer verlangt hat:
//  1. Pruefen laedt nichts, Laden installiert nichts, und beim Beenden
//     passiert nichts von selbst.
//  2. Mac, Windows portable und jeder UNSIGNIERTE Windows-Bau laden nie — sie
//     nennen den Weg von Hand. Frei wird der Installationsweg erst mit
//     `publisherName` in `app-update.yml` UND einer bestaetigten Signatur.
//  3. Offline, Fehlschlag, falsche SHA-512 und ein Installer, der still
//     aufgibt, kommen als Meldung an; die App laeuft weiter.
//  4. Die Adresse der Release-Seite laesst sich nicht unterschieben.
//  5. Das Manifest im Release passt zu den Dateien — sonst faellt es beim Bau auf.
//  6. Der Weg ist verdrahtet: Menue, Dialog, Workflow.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quelltext } from './lib/sources.mjs';
import { manifestMaengel } from './release-manifest.mjs';

const require = createRequire(import.meta.url);
const { createUpdates, isNewer, notesText, releaseUrl } = require('../electron/updater.cjs');
const { herausgeber, passt, signaturGilt } = require('../electron/signatur.cjs');
const lies = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

const HERAUSGEBER = 'CN=Lars Zumpe, O=Lars Zumpe, C=DE';
const INSTALLER = 'C:\\Cache\\pending\\Setup.exe';

interface Wunsch {
  /** Inhalt von `app-update.yml`; ein Fehler heisst: die Datei fehlt. */
  config?: unknown;
  /** Was Windows zur Signatur sagt, je Aufruf der Reihe nach. */
  signatur?: boolean[];
  version?: string; fehler?: Error; ladefehler?: Error; platform?: string; portable?: boolean; packaged?: boolean;
}

const baue = (w: Wunsch = {}) => {
  const rufe: string[] = [];
  const ereignisse: { kind: string; percent?: number; message?: string }[] = [];
  const geoeffnet: string[] = [];
  const geprueft: [string[], string][] = [];
  const updater = Object.assign(new EventEmitter(), {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    checkForUpdates: async () => {
      rufe.push('check');
      if (w.fehler) throw w.fehler;
      return { updateInfo: { version: w.version ?? '9.9.0', releaseDate: '2027-01-05T08:00:00Z', releaseNotes: '<h2>Neu</h2><ul><li>A &amp; B</li></ul>' } };
    },
    downloadUpdate: async () => {
      rufe.push('download');
      updater.emit('download-progress', { percent: 41.7 });
      if (w.ladefehler) throw w.ladefehler;
      return [INSTALLER];
    },
    quitAndInstall: () => { rufe.push('install'); },
  });
  const u = createUpdates({
    loadUpdater: () => updater,
    app: { isPackaged: w.packaged ?? true, getVersion: () => '4.4.0' },
    shell: { openExternal: async (url: string) => { geoeffnet.push(url); } },
    platform: w.platform ?? 'win32',
    portable: w.portable ?? false,
    readConfig: () => {
      if (w.config instanceof Error) throw w.config;
      return w.config === undefined ? { provider: 'github', publisherName: [HERAUSGEBER] } : w.config;
    },
    checkSignature: async (namen: string[], datei: string) => {
      geprueft.push([namen, datei]);
      return w.signatur?.[geprueft.length - 1] ?? true;
    },
    send: (e: { kind: string }) => ereignisse.push(e),
    watchdogMs: 5,
  });
  return { u, updater, rufe, ereignisse, geoeffnet, geprueft };
};
const warte = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

// ── 1. Drei Schritte ───────────────────────────────────────────────────────
{
  const { u, updater, rufe, ereignisse, geprueft } = baue();
  assert.deepEqual(await u.download(), { ok: false }, 'laden geht ohne vorherige Pruefung');
  assert.deepEqual(await u.install(), { ok: false }, 'installieren geht ohne geladene Version');
  assert.deepEqual(rufe, []);

  const r = await u.check();
  assert.equal(r.state, 'available');
  assert.equal(r.latest, '9.9.0');
  assert.equal(r.releaseDate, '2027-01-05T08:00:00Z');
  assert.equal(r.notes, 'Neu\n• A & B');
  assert.equal(r.manual, undefined);
  assert.deepEqual(rufe, ['check'], 'die Pruefung hat geladen');
  assert.deepEqual([updater.autoDownload, updater.autoInstallOnAppQuit, updater.allowDowngrade], [false, false, false]);
  assert.deepEqual(await u.install(), { ok: false }, 'installieren geht, ohne dass geladen wurde');

  // Zwei Klicks laden einmal.
  const [a, b] = await Promise.all([u.download(), u.download()]);
  assert.deepEqual([a, b], [{ ok: true }, { ok: true }]);
  assert.deepEqual(rufe, ['check', 'download'], 'geladen wurde mehrfach oder gleich installiert');
  assert.deepEqual(ereignisse, [{ kind: 'progress', percent: 42 }]);
  assert.equal((await u.check()).ready, true, 'die geladene Version wird vergessen');

  assert.deepEqual(await u.install(), { ok: true });
  await warte(40);
  assert.equal(rufe.at(-1), 'install');
  assert.deepEqual(geprueft, [[[HERAUSGEBER], INSTALLER], [[HERAUSGEBER], INSTALLER]], 'geprueft wird nach dem Laden und vor dem Start');
  // Die App laeuft hier weiter — genau dann muss sie es sagen.
  assert.deepEqual(ereignisse.at(-1), { kind: 'install-failed' });
}

// ── 2. Wo die App sich nicht ersetzen kann ─────────────────────────────────
for (const [platform, portable, grund] of [['darwin', false, 'mac'], ['win32', true, 'portable'], ['linux', false, 'other']] as const) {
  const { u, rufe } = baue({ platform, portable });
  const r = await u.check();
  assert.equal(r.manual, grund);
  assert.deepEqual(await u.download(), { ok: false });
  assert.deepEqual(rufe, ['check'], `${grund}: es wurde geladen`);
}

// Ohne `publisherName` ist der Installationsweg gesperrt, auch wenn jemand die
// IPC-Aufrufe am Dialog vorbei schickt. electron-updater selbst wuerde den
// Installer hier ungeprueft starten.
for (const [fall, config] of [
  ['ohne publisherName', { provider: 'github', owner: 'larszu', repo: 'lz-light-planner' }],
  ['publisherName null', { publisherName: null }],
  ['publisherName leer', { publisherName: [] }],
  ['publisherName nur Leerzeichen', { publisherName: ['  ', ''] }],
  ['app-update.yml fehlt', new Error('ENOENT')],
  ['app-update.yml leer', null],
] as const) {
  const { u, rufe, geprueft, geoeffnet } = baue({ config });
  const r = await u.check();
  assert.deepEqual([r.state, r.manual, r.ready], ['available', 'unsigned', undefined], fall);
  assert.deepEqual(await u.download(), { ok: false }, `${fall}: Laden ist frei`);
  assert.deepEqual(await u.install(), { ok: false }, `${fall}: Installieren ist frei`);
  await warte(20);
  assert.deepEqual([rufe, geprueft], [['check'], []], `${fall}: es wurde geladen oder gestartet`);
  await u.openRelease(r.latest);
  assert.equal(geoeffnet.length, 1);
}

// Mit publisherName, aber ohne bestaetigte Signatur: nichts wird gestartet.
{
  const nach = baue({ signatur: [false] });
  await nach.u.check();
  assert.deepEqual(await nach.u.download(), { ok: false, reason: 'signature' });
  assert.deepEqual(await nach.u.install(), { ok: false });
  const vor = baue({ signatur: [true, false] });
  await vor.u.check();
  assert.deepEqual(await vor.u.download(), { ok: true });
  assert.deepEqual(await vor.u.install(), { ok: false, reason: 'signature' }, 'eine nach dem Laden getauschte Datei startet');
  assert.deepEqual(await vor.u.install(), { ok: false });
  await warte(20);
  assert.ok(!nach.rufe.includes('install') && !vor.rufe.includes('install'));
}

// Die Pruefung selbst: gueltig heisst Status 0, dieselbe Datei, unser Name.
{
  assert.deepEqual(herausgeber({ publisherName: ' Lars Zumpe ' }), ['Lars Zumpe']);
  const gut = { status: 0, path: INSTALLER, subject: 'CN=Lars Zumpe, O=Lars Zumpe, L=Berlin, C=DE' };
  const gilt = (antwort: unknown, namen = [HERAUSGEBER]) => signaturGilt(namen, INSTALLER, async () => antwort);
  assert.equal(await gilt(gut), true);
  assert.equal(await gilt(gut, ['Lars Zumpe']), true);
  assert.equal(await gilt(gut, []), false, 'ohne Herausgeber gilt jede Signatur');
  assert.equal(await gilt({ ...gut, status: 2 }), false, 'NotSigned geht durch');
  assert.equal(await gilt({ ...gut, path: 'C:\\anders.exe' }), false);
  assert.equal(await gilt({ ...gut, path: undefined }), false);
  assert.equal(await gilt({ ...gut, subject: 'CN=Fremd, O=Lars Zumpe, C=DE' }), false);
  assert.equal(await gilt({ ...gut, subject: 'CN="Fremd, CN=Lars Zumpe", O=X' }, ['Lars Zumpe']), false, 'ein Name im Namen geht durch');
  assert.equal(await gilt(null), false);
  assert.equal(passt('O=Lars Zumpe', ['O=Lars Zumpe']), false, 'ohne CN ist der Herausgeber nicht benannt');
  // electron-updater liesse die Pruefung hier aus. Hier heisst es Nein.
  assert.equal(await signaturGilt([HERAUSGEBER], INSTALLER, async () => { throw new Error('PowerShell fehlt'); }), false);
  assert.equal(await signaturGilt([HERAUSGEBER], null, async () => gut), false);
  // Ohne Einspeisung laeuft der echte Weg; wo es kein PowerShell gibt, ist es ein Nein.
  if (process.platform !== 'win32') assert.equal(await signaturGilt([HERAUSGEBER], INSTALLER), false);
}

// ── 3. Was schiefgeht, wird gesagt ─────────────────────────────────────────
{
  assert.equal((await baue({ fehler: new Error('net::ERR_INTERNET_DISCONNECTED') }).u.check()).state, 'offline');
  assert.equal((await baue({ fehler: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) }).u.check()).state, 'offline');
  const kaputt = await baue({ fehler: new Error('Cannot find latest.yml in the latest release artifacts\nStapel') }).u.check();
  assert.equal(kaputt.state, 'failed');
  assert.equal(kaputt.message, 'Cannot find latest.yml in the latest release artifacts');
  assert.deepEqual(await baue({ version: '4.4.0' }).u.check(), { state: 'current', current: '4.4.0' });
  assert.equal((await baue({ version: '4.3.9' }).u.check()).state, 'current', 'ein Rueckschritt wird angeboten');
  const dev = baue({ packaged: false });
  assert.equal((await dev.u.check()).state, 'unsupported');
  assert.deepEqual(dev.rufe, []);

  const falsch = baue({ ladefehler: new Error('sha512 checksum mismatch') });
  await falsch.u.check();
  assert.deepEqual(await falsch.u.download(), { ok: false, message: 'sha512 checksum mismatch' });
  assert.deepEqual(await falsch.u.install(), { ok: false }, 'eine abgelehnte Datei laesst sich installieren');

  // Der genaue Grund bleibt stehen; der Waechter ueberschreibt ihn nicht.
  const abbruch = baue();
  await abbruch.u.check();
  await abbruch.u.download();
  abbruch.updater.quitAndInstall = () => { abbruch.updater.emit('error', new Error('EACCES')); };
  await abbruch.u.install();
  await warte(40);
  assert.deepEqual(abbruch.ereignisse.filter((e) => e.kind === 'install-failed'), [{ kind: 'install-failed', message: 'EACCES' }]);
}

// ── 4. Versionen, Texte, Adresse ───────────────────────────────────────────
{
  assert.ok(isNewer('4.10.0', '4.9.9') && isNewer('5.0.0', '5.0.0-beta.2') && isNewer('5.0.0-beta.10', '5.0.0-beta.2'));
  assert.ok(!isNewer('4.4.0', '4.4.0') && !isNewer('5.0.0-beta.1', '5.0.0') && !isNewer('neu', '4.4.0'));
  assert.ok(notesText('x'.repeat(5000)).length < 1210);
  assert.equal(notesText(null), '');
  const { u, geoeffnet } = baue();
  await u.openRelease('4.5.0');
  await u.openRelease('../../../boese');
  await u.openRelease({ toString: () => 'x' });
  const basis = 'https://github.com/larszu/lz-light-planner/releases';
  assert.deepEqual(geoeffnet, [`${basis}/tag/v4.5.0`, `${basis}/latest`, `${basis}/latest`]);
  assert.equal(releaseUrl(undefined), `${basis}/latest`);
}

// ── 5. Das Manifest im Release ─────────────────────────────────────────────
{
  const ordner = mkdtempSync(join(tmpdir(), 'lp-manifest-'));
  try {
    const inhalt = Buffer.from('Installer');
    const sha = createHash('sha512').update(inhalt).digest('base64');
    const schreibe = (version: string, sha512: string, url = 'Setup.exe') => writeFileSync(join(ordner, 'latest.yml'),
      `version: ${version}\nfiles:\n  - url: ${url}\n    sha512: ${sha512}\n    size: ${inhalt.length}\nreleaseDate: '2027-01-05T08:00:00.000Z'\n`);
    writeFileSync(join(ordner, 'Setup.exe'), inhalt);
    schreibe('4.5.0', sha);
    assert.deepEqual(manifestMaengel(ordner, '4.5.0', 'latest.yml'), []);
    assert.equal(manifestMaengel(ordner, '4.6.0', 'latest.yml').length, 1, 'fremde Version geht durch');
    assert.equal(manifestMaengel(ordner, '4.5.0', 'latest-mac.yml').length, 1, 'fehlendes Manifest geht durch');
    schreibe('4.5.0', createHash('sha512').update('anders').digest('base64'));
    assert.match(manifestMaengel(ordner, '4.5.0', 'latest.yml').join(), /SHA-512/);
    schreibe('4.5.0', sha, 'Fehlt.exe');
    assert.match(manifestMaengel(ordner, '4.5.0', 'latest.yml').join(), /fehlt/);
    schreibe('4.5.0', sha, '../Setup.exe');
    assert.match(manifestMaengel(ordner, '4.5.0', 'latest.yml').join(), /unerwarteter Dateiname/);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

// ── 6. Verdrahtet ──────────────────────────────────────────────────────────
{
  const main = lies('../electron/main.cjs');
  const preload = lies('../electron/preload.cjs');
  for (const kanal of ['updates:check', 'updates:download', 'updates:install', 'updates:open-release']) {
    assert.ok(main.includes(`ipcMain.handle('${kanal}'`) && preload.includes(`ipcRenderer.invoke('${kanal}'`), `${kanal} ist nicht verbunden`);
  }
  assert.match(quelltext('menuemodell'), /'menu\.updates'/, 'der Menueeintrag fehlt');
  const app = quelltext('app');
  assert.match(app, /<UpdateDialog/);
  assert.doesNotMatch(app, /updatesBridge\(\)\?*\.(download|install)/, 'die App laedt oder installiert ohne Dialog');

  assert.match(app, /if \(!checksOnStart\(\)\) return;\s*void updatesBridge\(\)\?\.check/, 'die App prueft beim Start ungefragt');
  assert.match(main, /readConfig: .*'app-update\.yml'/, 'der Herausgeber kommt nicht aus der Konfiguration des Pakets');
  assert.doesNotMatch(main, /checkSignature/, 'die App ersetzt die Signaturpruefung');

  const pkg = JSON.parse(lies('../package.json')) as {
    dependencies: Record<string, string>; build: { publish: { provider: string; owner: string; repo: string }[] };
  };
  assert.ok(pkg.dependencies['electron-updater'] && pkg.dependencies['js-yaml'], 'electron-updater oder js-yaml fehlt im Paket');
  assert.equal(pkg.build.publish[0].repo, 'lz-light-planner');
  const release = lies('../.github/workflows/release.yml');
  assert.match(release, /release\/latest\*\.yml/);
  assert.match(release, /artifacts\/latest\*\.yml/);
  assert.match(release, /node scripts\/release-manifest\.mjs release/);
}

console.log('OK updates-check: pruefen, laden, installieren sind drei Schritte, und ohne bestaetigte Signatur startet kein Installer.');
