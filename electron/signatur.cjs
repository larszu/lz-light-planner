// ───────────────────────────────────────────────────────────────────────────
// Signaturpruefung fuer den Windows-Installer (#196).
//
// electron-updater prueft die Signatur nur, wenn `publisherName` in
// `app-update.yml` steht, und laesst sie in drei Faellen still aus: ohne
// diesen Eintrag, wenn PowerShell nicht antwortet, und wenn die Datei schon im
// Zwischenspeicher liegt. Ein unsignierter Installer liefe dann los. Darum
// prueft die App selbst, und jeder Zweifel zaehlt als Nein.
// ───────────────────────────────────────────────────────────────────────────
'use strict';

const { execFile } = require('node:child_process');
const path = require('node:path');

/** Die Herausgeber aus dem Inhalt von `app-update.yml`; leer heisst: dieser Bau ist nicht signiert. */
function herausgeber(config) {
  const wert = config && typeof config === 'object' ? config.publisherName : null;
  const liste = Array.isArray(wert) ? wert : [wert];
  return liste.filter((n) => typeof n === 'string' && n.trim() !== '').map((n) => n.trim());
}

/** „CN=Lars Zumpe, O=…" in Paare zerlegen; ein Komma in Anfuehrungszeichen trennt nicht. */
function dn(text) {
  const paare = new Map();
  for (const teil of String(text || '').match(/(?:"(?:[^"]|"")*"|[^,"])+/g) || []) {
    const i = teil.indexOf('=');
    if (i <= 0) continue;
    const wert = teil.slice(i + 1).trim();
    paare.set(teil.slice(0, i).trim().toUpperCase(), wert.startsWith('"') ? wert.slice(1, -1).replace(/""/g, '"') : wert);
  }
  return paare;
}

/** Gehoert das Zertifikat einem der Herausgeber? Voller Name: jede Angabe muss stimmen; sonst der CN. */
function passt(subject, namen) {
  const ist = dn(subject);
  return namen.some((name) => {
    const soll = dn(name);
    if (soll.size === 0) return ist.get('CN') === name;
    return soll.has('CN') && [...soll].every(([k, v]) => ist.get(k) === v);
  });
}

// Der Pfad kommt als Umgebungsvariable herein, nie als Teil des Befehls.
const BEFEHL = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; '
  + '$s = Get-AuthenticodeSignature -LiteralPath $env:LZ_UPDATE_FILE; '
  + '@{ status = [int]$s.Status; path = $s.Path; subject = $s.SignerCertificate.Subject } | ConvertTo-Json -Compress';

function windowsSignatur(datei) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PSMODULEPATH'));
  const wurzel = process.env.SystemRoot || 'C:\\Windows';
  const exe = path.win32.join(wurzel, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve, reject) => {
    execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', BEFEHL],
      { env: { ...env, LZ_UPDATE_FILE: datei }, timeout: 30000, windowsHide: true },
      (err, stdout) => {
        if (err) { reject(err); return; }
        try { resolve(JSON.parse(stdout)); } catch (e) { reject(e); }
      });
  });
}

/** Liefert nur dann `true`, wenn Windows die Signatur fuer gueltig haelt und sie vom Herausgeber stammt. */
async function signaturGilt(namen, datei, lesen = windowsSignatur) {
  if (namen.length === 0 || typeof datei !== 'string' || datei === '') return false;
  try {
    const s = await lesen(datei);
    return !!s && s.status === 0
      && typeof s.path === 'string' && path.win32.normalize(s.path) === path.win32.normalize(datei)
      && passt(s.subject, namen);
  } catch {
    return false;
  }
}

module.exports = { herausgeber, passt, signaturGilt };
