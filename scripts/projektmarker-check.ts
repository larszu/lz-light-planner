// ───────────────────────────────────────────────────────────────────────────
// Zentrale Projektnummer aus `.lzm-projekt.json` (P2026-NNN).
// Lauf: `npm run projektmarker:check`
//
// WARUM ES DAS GIBT: Die Nummer soll in der Planungsdatei stehen, damit sich
// Plan, Resolve-Projekt, Rechnung und Ordner zuordnen lassen. Der Hauptprozess
// sucht den Marker aufwaerts und ergaenzt `meta.projectNumber`. Geprueft wird:
// Marker in Ordner und weiter oben, der naechste gewinnt, kaputt/fremd wird
// ignoriert, eine vorhandene Nummer wird NIE ueberschrieben, Dateien ohne
// `meta` (.avplan, .venue.json) bleiben unberuehrt, die Anzeige im Titel.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { projectTitle } from '../src/utils/projectNumber.ts';

const { findeProjektNummer, mitProjektNummer, textMitProjektNummer, MARKER_NAME } = createRequire(import.meta.url)(
  '../electron/lzmProjektMarker.cjs',
);

const root = mkdtempSync(path.join(tmpdir(), 'lzm-marker-'));
try {
  const marker = (dir: string, content: string) => writeFileSync(path.join(dir, MARKER_NAME), content);

  // Marker im Ordner und weiter oben.
  marker(root, JSON.stringify({ nummer: 'P2026-007' }));
  const tief = path.join(root, 'a', 'b');
  mkdirSync(tief, { recursive: true });
  assert.equal(findeProjektNummer(path.join(root, 'plan.lightplan.json')), 'P2026-007');
  assert.equal(findeProjektNummer(path.join(tief, 'plan.lightplan.json')), 'P2026-007');

  // Der naechste Marker gewinnt.
  const sub = path.join(root, 'x');
  mkdirSync(sub);
  marker(sub, JSON.stringify({ nummer: 'P2026-002' }));
  assert.equal(findeProjektNummer(path.join(sub, 'p.json')), 'P2026-002');

  // Kaputter und fremder Marker: ignoriert, die Suche geht weiter nach oben.
  marker(sub, '{kaputt');
  assert.equal(findeProjektNummer(path.join(sub, 'p.json')), 'P2026-007');
  marker(sub, JSON.stringify({ nummer: 'quatsch' }));
  assert.equal(findeProjektNummer(path.join(sub, 'p.json')), 'P2026-007');

  // Neues Format 2026_003 und S2026_003, Altformat P2026-003 weiter erkannt.
  for (const n of ['2026_003', 'S2026_003', 'P2026-003', 'S2026-003']) {
    marker(sub, JSON.stringify({ nummer: n }));
    assert.equal(findeProjektNummer(path.join(sub, 'p.json')), n);
  }
  marker(sub, JSON.stringify({ nummer: 'P2026_003' }));
  assert.equal(findeProjektNummer(path.join(sub, 'p.json')), 'P2026-007');

  // Eintragen ja, ueberschreiben nie.
  const f = path.join(root, 'p.lightplan.json');
  assert.equal(mitProjektNummer({ meta: { name: 'x' } }, f).meta.projectNumber, 'P2026-007');
  const vorhanden = { meta: { name: 'x', projectNumber: '4711' } };
  assert.equal(mitProjektNummer(vorhanden, f), vorhanden);
  assert.equal(mitProjektNummer(null, f), null);

  // Dateitext: ergaenzt; vorhandene Nummer, Dateien ohne meta und kaputter Text bleiben unberuehrt.
  const neu = textMitProjektNummer(JSON.stringify({ meta: { name: 'x' }, fixtures: [] }), f);
  assert.equal(JSON.parse(neu.text).meta.projectNumber, 'P2026-007');
  assert.equal(neu.projectNumber, 'P2026-007');
  const alt = JSON.stringify({ meta: { name: 'x', projectNumber: 'A-1' } });
  assert.equal(textMitProjektNummer(alt, f).text, alt);
  const avplan = JSON.stringify({ kind: 'avplan', venue: {} });
  assert.equal(textMitProjektNummer(avplan, f).text, avplan);
  assert.equal(textMitProjektNummer('{kaputt', f).text, '{kaputt');

  // Anzeige im Titel.
  assert.equal(projectTitle({ name: 'Halle', projectNumber: 'P2026-007' }), 'P2026-007 · Halle');
  assert.equal(projectTitle({ name: 'Halle' }), 'Halle');
  assert.equal(projectTitle(undefined, 'Lichtplan'), 'Lichtplan');
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log('OK projektmarker-check: Marker aufwaerts, naechster gewinnt, kaputt ignoriert, nie ueberschrieben.');
