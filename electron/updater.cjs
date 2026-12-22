// ───────────────────────────────────────────────────────────────────────────
// Updates nur nach Zustimmung (#196).
//
// Pruefen, Laden und Installieren sind DREI Aufrufe, und jeder kommt aus einem
// Klick. Beim Start prueft die App nur, wenn der Nutzer das eingeschaltet hat.
// Kein stiller Download, keine Installation beim Beenden.
//
// Zwei Wege:
//  - Von Hand (Mac, Windows portable, jeder unsignierte Windows-Bau): die App
//    nennt die neue Version und oeffnet auf Wunsch die Release-Seite. Mehr
//    nicht; sie laedt keine Datei und startet keine.
//  - Windows-Installer aus einem SIGNIERTEN Bau: laden, Signatur pruefen,
//    auf Wunsch starten. Frei ist dieser Weg nur, wenn `publisherName` in
//    `app-update.yml` steht (electron-builder schreibt ihn beim Signieren
//    hinein) und `signatur.cjs` die geladene Datei bestaetigt, nach dem Laden
//    und noch einmal unmittelbar vor dem Start. Ohne Signatur sicherte nur die
//    SHA-512 aus `latest.yml`, und die ist selbst nicht signiert.
//
// Die Abhaengigkeiten kommen als Parameter herein, damit `updates:check` den
// Ablauf ohne Electron und ohne Netz faehrt.
// ───────────────────────────────────────────────────────────────────────────
'use strict';

const { herausgeber, signaturGilt } = require('./signatur.cjs');

const RELEASES = 'https://github.com/larszu/lz-light-planner/releases';
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
/** So lange nach „Neu starten" muss die App beendet sein; sonst hat der Installer aufgegeben. */
const QUIT_WATCHDOG_MS = 20000;

/** Ist `a` neuer als `b`? Vorabversionen zaehlen vor der fertigen Fassung. */
function isNewer(a, b) {
  if (!SEMVER.test(a) || !SEMVER.test(b)) return false;
  const teile = (v) => {
    const i = v.indexOf('-');
    return { zahlen: (i < 0 ? v : v.slice(0, i)).split('.').map(Number), vorab: i < 0 ? null : v.slice(i + 1) };
  };
  const x = teile(a);
  const y = teile(b);
  for (let i = 0; i < 3; i += 1) {
    if (x.zahlen[i] !== y.zahlen[i]) return x.zahlen[i] > y.zahlen[i];
  }
  if (x.vorab === y.vorab) return false;
  if (x.vorab === null) return true;
  if (y.vorab === null) return false;
  return x.vorab.localeCompare(y.vorab, 'en', { numeric: true }) > 0;
}

/** Die Adresse baut die App selbst; aus dem Netz kommt hoechstens eine gueltige Versionsnummer hinein. */
const releaseUrl = (version) =>
  typeof version === 'string' && SEMVER.test(version) ? `${RELEASES}/tag/v${version}` : `${RELEASES}/latest`;

/** GitHub liefert die Aenderungen als HTML; der Dialog zeigt reinen Text. */
function notesText(notes, max = 1200) {
  const roh = Array.isArray(notes) ? notes.map((n) => (n && n.note) || '').join('\n') : String(notes || '');
  const text = roh
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>|<\/(p|h\d|ul|ol|div)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

const OFFLINE = /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK_CHANGED|ERR_CONNECTION_|ERR_ADDRESS_UNREACHABLE|ERR_TIMED_OUT|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT/;

const fehlerText = (err) => String((err && err.message) || err).split('\n')[0].slice(0, 300);

/**
 * @param {object} d
 * @param {() => object} d.loadUpdater  liefert den `autoUpdater` (erst bei Bedarf geladen)
 * @param {{ isPackaged: boolean, getVersion: () => string }} d.app
 * @param {{ openExternal: (url: string) => Promise<void> }} d.shell
 * @param {string} d.platform
 * @param {boolean} d.portable
 * @param {() => object | null} d.readConfig  Inhalt von `app-update.yml`, `null` wenn sie fehlt
 * @param {(namen: string[], datei: string) => Promise<boolean>} d.checkSignature
 * @param {(ereignis: object) => void} d.send
 */
function createUpdates({
  loadUpdater, app, shell, platform, portable, send, readConfig, checkSignature = signaturGilt, watchdogMs = QUIT_WATCHDOG_MS,
}) {
  let updater = null;
  /** Version, die geprueft wurde und sich laden laesst / die geladen und geprueft ist. */
  let angeboten = null;
  let geladen = null;
  /** Der Pfad des geladenen Installers, fuer die zweite Pruefung vor dem Start. */
  let datei = null;
  /** „Neu starten" wurde gewaehlt. */
  let installiert = false;
  /** Der laufende Ladevorgang; ein zweiter Klick haengt sich an, statt neu zu laden. */
  let laedt = null;
  /** Ein Fehlschlag je Versuch reicht: der Waechter soll keine genauere Meldung ueberschreiben. */
  let gemeldet = false;

  /** Wer den Installer signiert haben muss. Fehlt die Angabe, bleibt der Weg gesperrt. */
  const namen = () => {
    try { return herausgeber(readConfig()); } catch { return []; }
  };
  /** Warum die App sich hier nicht selbst ersetzt; `null` gibt Laden und Installieren frei. */
  const vonHand = () => {
    if (platform === 'darwin') return 'mac';
    if (platform !== 'win32') return 'other';
    if (portable) return 'portable';
    return namen().length === 0 ? 'unsigned' : null;
  };

  const gescheitert = (err) => {
    if (gemeldet) return;
    gemeldet = true;
    send({ kind: 'install-failed', ...(err ? { message: fehlerText(err) } : {}) });
  };

  const holen = () => {
    if (updater) return updater;
    updater = loadUpdater();
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;
    updater.on('download-progress', (p) => send({ kind: 'progress', percent: Math.round(p.percent) }));
    // Ohne Zuhoerer wuerfe Node den Fehler als unbehandelte Ausnahme.
    updater.on('error', (err) => { if (installiert) gescheitert(err); });
    return updater;
  };

  return {
    async check() {
      const current = app.getVersion();
      if (!app.isPackaged) return { state: 'unsupported', current };
      try {
        const result = await holen().checkForUpdates();
        const info = result && result.updateInfo;
        if (!info || !isNewer(info.version, current)) return { state: 'current', current };
        const manual = vonHand();
        angeboten = manual ? null : info.version;
        return {
          state: 'available',
          current,
          latest: info.version,
          releaseDate: info.releaseDate,
          notes: notesText(info.releaseNotes),
          ...(manual ? { manual } : {}),
          ...(geladen === info.version ? { ready: true } : {}),
        };
      } catch (err) {
        const message = fehlerText(err);
        return { state: OFFLINE.test(`${(err && err.code) || ''} ${message}`) ? 'offline' : 'failed', current, message };
      }
    },

    async download() {
      if (!angeboten || vonHand()) return { ok: false };
      if (geladen === angeboten) return { ok: true };
      const version = angeboten;
      // electron-updater vergleicht die Datei mit der SHA-512 des Manifests und
      // wirft bei Abweichung. Erst die bestaetigte Signatur gibt sie frei.
      if (!laedt) {
        laedt = Promise.resolve(holen().downloadUpdate())
          .then(async (dateien) => {
            const pfad = Array.isArray(dateien) ? dateien[0] : null;
            if (!(await checkSignature(namen(), pfad))) return { ok: false, reason: 'signature' };
            geladen = version;
            datei = pfad;
            return { ok: true };
          })
          .catch((err) => ({ ok: false, message: fehlerText(err) }))
          .finally(() => { laedt = null; });
      }
      return laedt;
    },

    async install() {
      if (!geladen || vonHand()) return { ok: false };
      // Zwischen Laden und Klick koennen Tage liegen; die Datei wird neu geprueft.
      if (!(await checkSignature(namen(), datei))) {
        geladen = null;
        datei = null;
        return { ok: false, reason: 'signature' };
      }
      installiert = true;
      gemeldet = false;
      setImmediate(() => {
        try {
          updater.quitAndInstall();
        } catch (err) {
          gescheitert(err);
          return;
        }
        // Laeuft die App danach noch, hat der Installer still aufgegeben.
        setTimeout(() => gescheitert(null), watchdogMs).unref();
      });
      return { ok: true };
    },

    async openRelease(version) {
      await shell.openExternal(releaseUrl(version));
      return true;
    },
  };
}

module.exports = { createUpdates, isNewer, notesText, releaseUrl };
