// ───────────────────────────────────────────────────────────────────────────
// Belichtungsmesser am Motiv (#152).
//
//  1. Der Messpunkt ist der Kopf: Pose, Groesse, Podest und Blickrichtung zaehlen.
//  2. Die Lichtwerte folgen dem Abstandsquadrat und dem Einfallswinkel, die
//     Summe ist die Summe der Zeilen.
//  3. Verhaeltnis und Blendenstufen gegen von Hand gerechnete Zahlen.
//  4. Was nicht bestimmbar ist, bleibt offen statt 0 oder unendlich.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { facePoint, footcandles, luxForExposure, readSubject, stopsOff } from '../src/core/subjectMeter.ts';
import type { Person, PlacedFixture, StageElement } from '../src/types.ts';

const nah = (a: number, b: number, tol: number, was: string): void =>
  assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
const person = (o: Partial<Person> = {}): Person => ({ id: 'p', x: 0, y: 0, height: 1.75, label: '', ...o });

// ── 1. Messpunkt ───────────────────────────────────────────────────────────
const steht = facePoint(person(), []);
assert.ok(steht.z > 1.5 && steht.z < 1.7, `Gesicht einer stehenden Person in ${steht.z} m`);
nah(steht.nx, 0, 1e-9, 'Blick zum Publikum x');
nah(steht.ny, -1, 1e-9, 'Blick zum Publikum y');
assert.ok(facePoint(person({ pose: 'sitting' }), []).z < steht.z - 0.2, 'eine sitzende Person wird stehend gemessen');
nah(facePoint(person({ height: 1.6 }), []).z, (steht.z * 1.6) / 1.75, 1e-9, 'Groesse');
const podest = { id: 's', type: 'podium', x: -1, y: -1, width: 2, depth: 2, height: 0.6, rotation: 0, color: '#000', label: '' } as unknown as StageElement;
nah(facePoint(person(), [podest]).z, steht.z + 0.6, 1e-9, 'Podest');
nah(facePoint(person({ x: 5 }), [podest]).z, steht.z, 1e-9, 'Podest daneben');

// ── 2. Lichtwerte ──────────────────────────────────────────────────────────
const lampe = (id: string, o: Partial<PlacedFixture> = {}): PlacedFixture => ({
  id,
  fixture: {
    id: 't', name: 'Test', manufacturer: 'X', category: 'fresnel', wattage: 1000, lumens: 20000,
    beamAngle: 50, fieldAngle: 80, beamShape: 'round', beamRatioWH: 1, lensType: 'fresnel',
    colorTemp: 3200, weight: 8, mountType: 'clamp',
  },
  x: 0, y: -5, mountingHeight: 4, aimX: 0, aimY: 0, bodyRotation: 0, dimming: 100, ...o,
} as PlacedFixture);
{
  const eine = readSubject(steht, [lampe('a')], null, [], []);
  assert.equal(eine.lamps.length, 1);
  assert.ok(eine.total > 50);
  assert.equal(eine.ratio, undefined, 'ein Verhaeltnis mit nur einer Leuchte');

  // Zweite Leuchte gespiegelt und auf ein Viertel gedimmt.
  const zwei = readSubject(steht, [lampe('fill', { x: 3, y: -4, dimming: 25 }), lampe('key', { x: -3, y: -4 })], null, [], []);
  assert.deepEqual(zwei.lamps.map((l) => l.id), ['key', 'fill'], 'die staerkste zuerst');
  nah(zwei.ratio!, 4, 0.01, 'Verhaeltnis');
  nah(zwei.total, zwei.lamps[0].lux + zwei.lamps[1].lux, 1e-6, 'Summe');

  // Von hinten kommt am Gesicht nichts an, und eine ausgeblendete zaehlt nicht.
  assert.equal(readSubject(steht, [lampe('hinten', { y: 5 }), lampe('aus', { hidden: true })], null, [], []).total, 0);
  // Doppelter Abstand auf derselben Achse: ein Viertel. Beide Leuchten liegen
  // auf der Geraden vom Zielpunkt aus, der Winkel ist also gleich.
  const ziel = { x: 0, y: 0, z: 0, nx: 0, ny: -1 };
  const nahe = readSubject(ziel, [lampe('n')], null, [], []).total;
  const fern = readSubject(ziel, [lampe('f', { y: -10, mountingHeight: 8 })], null, [], []).total;
  nah(nahe / fern, 4, 0.01, 'Abstandsquadrat');
}

// ── 3. Blenden ─────────────────────────────────────────────────────────────
nah(footcandles(1000), 92.903, 0.001, '1000 lx in fc');
// E = 250 · 4² · 50 / 800 = 250 lx
const e = { aperture: 4, iso: 800, shutter: 50, nd: 0 };
nah(luxForExposure(e)!, 250, 1e-9, 'Sollwert');
nah(stopsOff(250, e)!, 0, 1e-9, 'passt');
nah(stopsOff(1000, e)!, 2, 1e-9, 'vierfaches Licht');
nah(stopsOff(125, e)!, -1, 1e-9, 'halbes Licht');
nah(stopsOff(1000, { ...e, nd: 2 })!, 0, 1e-9, 'ND 2 Blenden');
nah(stopsOff(250, { ...e, iso: 1600 })!, 1, 1e-9, 'doppelte ISO');
nah(stopsOff(250, { ...e, shutter: 100 })!, -1, 1e-9, 'halbe Zeit');

// ── 4. Offen statt erfunden ────────────────────────────────────────────────
assert.equal(stopsOff(0, e), undefined);
for (const kaputt of [{ aperture: 0 }, { iso: 0 }, { shutter: 0 }, { nd: -1 }]) {
  assert.equal(stopsOff(500, { ...e, ...kaputt }), undefined, JSON.stringify(kaputt));
}
// Die Einschraenkung steht in der Oberflaeche.
const ui = readFileSync(new URL('../src/components/SubjectMeter.tsx', import.meta.url), 'utf8');
assert.match(ui, /walls and flags do not block them here, reflections are not included/);

console.log('OK subject-meter-check: Messpunkt am Kopf, Abstandsquadrat, Verhaeltnis und Blendenstufen stimmen.');
