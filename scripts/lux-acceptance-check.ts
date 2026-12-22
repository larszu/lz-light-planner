// ───────────────────────────────────────────────────────────────────────────
// Lux-Abnahme (#195): geplant gegen gemessen, am selben Ort.
//
//  1. DER ABNAHMETEST AUS DEM ISSUE, Zahl fuer Zahl.
//  2. Der Planwert am Boden ist der Wert der HEATMAP — zwei Rechnungen waeren
//     zwei Wahrheiten. In anderer Lage sagt er, dass nur direktes Licht zaehlt.
//  3. Keine Messung geht verloren: weder durch eine zweite noch durch einen
//     geaenderten Plan. Ein anderer Patch ist kein anderes Licht.
//  4. Das Blatt nennt jeden Punkt, auch den ungemessenen.
//  5. Speichern und Laden, auch mit beschaedigten Eintraegen.
//  6. Der Weg ist verdrahtet.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  acceptanceTable, addReading, compare, countSeries, currentReading, lightKey, normalizeLuxSeries,
  plannedLux, pointResult, sceneFixtures, type AcceptanceLabels, type LightState,
} from '../src/core/luxAcceptance.ts';
import { computeHeatMap } from '../src/core/lightCalc.ts';
import { tableToCsv } from '../src/core/documentTables.ts';
import type { LuxPoint, LuxSeries, PlacedFixture, Scene, Wall } from '../src/types.ts';

const lies = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const lampe = (id: string, o: Partial<PlacedFixture> = {}): PlacedFixture => ({
  id,
  fixture: {
    id: 't', name: 'Test', manufacturer: 'X', category: 'profile', wattage: 750, lumens: 10000,
    beamAngle: 26, fieldAngle: 36, beamShape: 'round', beamRatioWH: 1, lensType: 'ellipsoidal',
    colorTemp: 3200, weight: 8, mountType: 'clamp',
  },
  x: 3, y: 3, mountingHeight: 6, aimX: 4, aimY: 4, bodyRotation: 0, dimming: 100, ...o,
} as PlacedFixture);
const licht = (fixtures: PlacedFixture[], walls: Wall[] = []): LightState => ({ fixtures, walls, ceilings: [], sun: null });
const punkt = (o: Partial<LuxPoint> = {}): LuxPoint => ({ id: 'p', name: 'Pult', x: 4, y: 4, z: 0, readings: [], ...o });

// ── 1. Der Abnahmetest ─────────────────────────────────────────────────────
{
  const plan = 'A';
  let p = punkt({ target: 500 });
  assert.equal(pointResult(p, plan, 10).verdict, 'open', 'ein fehlender Messwert bleibt offen');

  p = addReading(p, { id: 'r1', at: '2026-12-22T18:00:00.000Z', lux: 400, plan });
  assert.deepEqual(pointResult(p, plan, 10), { diff: -100, percent: -20, verdict: 'outside' });

  p = addReading(p, { id: 'r2', at: '2026-12-22T18:20:00.000Z', lux: 490, plan });
  const zweite = pointResult(p, plan, 10);
  assert.equal(zweite.diff, -10);
  assert.ok(Math.abs(zweite.percent! + 2) < 1e-9);
  assert.equal(zweite.verdict, 'inside');
  assert.equal(p.readings.length, 2, 'die erste Messung wurde ueberschrieben');

  assert.deepEqual(compare(0, 12, 10), { diff: 12, verdict: 'open' }, 'bei 0 lx Soll gibt es nur die Differenz');
  assert.deepEqual(compare(undefined, 12, 10), { verdict: 'open' });
  assert.deepEqual(compare(500, undefined, 10), { verdict: 'open' });
  // Die Grenze gehoert dazu, in beide Richtungen.
  for (const ist of [450, 550]) assert.equal(compare(500, ist, 10).verdict, 'inside', String(ist));
  for (const ist of [449, 551]) assert.equal(compare(500, ist, 10).verdict, 'outside', String(ist));
  // 0 lx gemessen ist ein Messwert, kein fehlender.
  assert.equal(compare(500, 0, 10).percent, -100);
  for (const unsinn of [Number.NaN, -1, Infinity]) {
    assert.equal(addReading(p, { id: 'x', at: '', lux: unsinn, plan }).readings.length, 2);
  }
}

// ── 2. Der Planwert ────────────────────────────────────────────────────────
{
  const wand: Wall = { id: 'w', x1: 0, y1: 0, x2: 8, y2: 0, height: 4, thickness: 0.1, color: '#fff', reflectance: 0.7, label: '' } as Wall;
  const leuchten = [lampe('a'), lampe('b', { x: 6, dimming: 60 }), lampe('aus', { hidden: true })];
  for (const waende of [[], [wand]]) {
    const { data } = computeHeatMap(leuchten, 3.95, 3.95, 0.1, 0.1, 1, 1, waende);
    const p = plannedLux(punkt(), licht(leuchten, waende));
    assert.equal(p.basis, 'heatmap');
    assert.ok(p.lux > 100);
    assert.ok(Math.abs(p.lux - data[0]) < 0.01, `Planwert ${p.lux}, Heatmap ${data[0]}`);
  }
  const hoch = plannedLux(punkt({ z: 1.5 }), licht(leuchten));
  assert.equal(hoch.basis, 'direct');
  // Zum Licht gedreht kommt etwas an, abgewandt nichts.
  const eine = licht([lampe('a', { x: 0, y: 4 })]);
  assert.ok(plannedLux(punkt({ z: 1.5, facing: 180 }), eine).lux > 10);
  assert.equal(plannedLux(punkt({ z: 1.5, facing: 0 }), eine).lux, 0);
}

// ── 3. Lichtstand ──────────────────────────────────────────────────────────
{
  const vorher = licht([lampe('a'), lampe('b')]);
  const key = lightKey(vorher);
  assert.equal(lightKey(licht([lampe('b'), lampe('a')])), key, 'die Reihenfolge zaehlt als Aenderung');
  assert.equal(lightKey(licht([lampe('a', { channel: 7, universe: 2, dmxAddress: 9, focused: true, focusNote: 'x' }), lampe('b')])), key,
    'ein neuer Patch macht Messungen alt');
  assert.notEqual(lightKey(licht([lampe('a', { x: 3.5 }), lampe('b')])), key);
  assert.notEqual(lightKey(licht([lampe('a', { dimming: 80 }), lampe('b')])), key);

  // Die Szene bestimmt den Stand, nicht das gerade eingestellte Licht.
  const szene: Scene = { id: 's', name: 'Talk', states: { a: { dimming: 50, currentColorTemp: undefined } } };
  const inSzene = lightKey(licht(sceneFixtures([lampe('a'), lampe('b')], szene)));
  assert.notEqual(inSzene, key);
  assert.equal(lightKey(licht(sceneFixtures([lampe('a', { dimming: 10 }), lampe('b')], szene))), inSzene);

  const p = addReading(punkt({ target: 500 }), { id: 'r', at: '2026-12-22T18:00:00.000Z', lux: 500, plan: key });
  assert.equal(currentReading(p, key)?.id, 'r');
  assert.equal(currentReading(p, 'anders'), undefined, 'eine alte Messung entscheidet ueber den neuen Plan');
  assert.equal(pointResult(p, 'anders', 10).verdict, 'open');
  assert.equal(p.readings.length, 1);
}

// ── 4. Das Blatt ───────────────────────────────────────────────────────────
const l: AcceptanceLabels = {
  header: Array.from({ length: 16 }, (_, i) => `H${i}`), currentLook: 'Current', missingScene: 'Deleted', up: 'up',
  verdict: { inside: 'in', outside: 'out', open: 'open' },
  basis: { heatmap: 'heatmap', direct: 'direct', manual: 'entered' }, planCurrent: 'now', planEarlier: 'earlier',
};
{
  let p = punkt({ target: 500 });
  p = addReading(p, { id: 'r1', at: '2026-12-22T18:00:00.000Z', lux: 400, plan: 'alt' });
  p = addReading({ ...p, target: 600 }, { id: 'r2', at: '2026-12-22T18:20:00.000Z', lux: 590, plan: 'neu' });
  const reihe: LuxSeries = {
    id: 's1', name: 'Reihe', sceneId: 'talk', tolerance: 10,
    points: [p, punkt({ id: 'q', name: 'Kante', z: 1.5, facing: 270, target: 300 }), punkt({ id: 'n', name: 'Null', target: 0, readings: [{ id: 'r', at: 'x', lux: 3, target: 0, plan: 'neu' }] })],
  };
  const tb = acceptanceTable([reihe], [{ id: 'talk', name: 'Talk', states: {} }], () => 'neu', l);
  assert.equal(tb.rows.length, 4, 'zwei Messungen, ein offener Punkt, ein Punkt mit 0 lx');
  for (const r of tb.rows) assert.equal(r.length, tb.header.length);
  // Die erste Messung behaelt ihr altes Soll und ist als frueherer Plan benannt.
  assert.deepEqual(tb.rows[0], ['Reihe', 'Talk', 'Pult', '4.00', '4.00', '0.00', 'up', '500', 'entered', '400', '-100', '-20.0', '±10', 'out', '2026-12-22T18:00:00.000Z', 'earlier']);
  assert.deepEqual(tb.rows[1].slice(7), ['600', 'entered', '590', '-10', '-1.7', '±10', 'in', '2026-12-22T18:20:00.000Z', 'now']);
  assert.deepEqual(tb.rows[2].slice(6), ['270°', '300', 'entered', '', '', '', '±10', 'open', '', '']);
  assert.deepEqual(tb.rows[3].slice(9, 12), ['3', '3', ''], '0 lx Soll zeigt eine Prozentzahl');
  assert.equal(acceptanceTable([reihe], [], () => 'neu', l).rows[0][1], 'Deleted');
  assert.equal(tableToCsv(tb).split('\r\n').length, 5);
  assert.deepEqual(countSeries(reihe, 'neu'), { inside: 1, outside: 0, open: 2 });

  // ── 5. Speichern und Laden ───────────────────────────────────────────────
  assert.deepEqual(normalizeLuxSeries(JSON.parse(JSON.stringify([reihe]))), [reihe]);
}
assert.deepEqual(normalizeLuxSeries(undefined), []);
assert.deepEqual(normalizeLuxSeries([null, { id: 'a', name: 'A', tolerance: -3, points: [{ x: 'nein' }, { id: 'p', name: 'P', x: 1, y: 2, readings: [{ lux: -4, at: 'x' }, { id: 'r', lux: 5, at: 'x', plan: 'k' }] }] }]), [
  { id: 'a', name: 'A', tolerance: 10, points: [{ id: 'p', name: 'P', x: 1, y: 2, z: 0, readings: [{ id: 'r', lux: 5, at: 'x', plan: 'k' }] }] },
]);

// ── 6. Verdrahtet ──────────────────────────────────────────────────────────
{
  const app = lies('../src/App.tsx');
  assert.equal([...app.matchAll(/\.\.\.\(luxSeries\.length > 0 \? \{ luxSeries \} : \{\}\),/g)].length, 4,
    'die Messreihen fehlen an einem der vier ProjectData-Bauplaetze und gingen dort beim Speichern verloren');
  assert.match(app, /setLuxSeries\(normalizeLuxSeries\(data\.luxSeries\)\)/, 'beim Laden bleiben fremde Messreihen stehen');
  assert.match(app, /onAddLuxPoint=\{handleAddLuxPoint\}/);
  assert.match(lies('../src/components/menuModel.ts'), /'menu\.lux'/);
  // Ein Punkt am Gesicht und der Belichtungsmesser (#152) messen an derselben Stelle.
  assert.match(lies('../src/components/LuxAcceptanceDialog.tsx'), /z: Math\.round\(facePoint\(p, stageElements\)\.z/);
  assert.match(lies('../src/components/PlanCanvas.tsx'), /activeTool === 'luxpoint'\) \{ onAddLuxPoint/);
}

console.log('OK lux-acceptance-check: geplant gegen gemessen, keine Messung geht verloren, Fehlendes bleibt offen.');
