// ───────────────────────────────────────────────────────────────────────────
// Lichtrechnung: jeder Baustein gegen eine Rechnung von Hand, dazu drei ganze
// Plaene gegen gespeicherte Sollwerte.
//
// Die Sollwerte (`browser/fixtures/*.soll.json`) sagen nicht, dass eine Zahl
// richtig ist, sondern dass sie sich nicht unbemerkt aendert. Richtig machen
// sie die Rechenfaelle davor. Aendert sich eine Zahl mit Absicht:
//   npm run lightcalc:check -- --schreiben
// und die neuen Werte im Vergleich ansehen, bevor sie eingecheckt werden.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  beamFrame, computeHeatMap, effectiveFieldAngleDeg, explainLux, floorLight, luxFromFixture, peakCandela, precomputeSurfaceSamples,
  sunLuxAt, surfaceLux, wallBounceAt,
} from '../src/core/lightCalc.ts';
import { quellcode } from './lib/sources.mjs';
import { gelLibrary } from '../src/core/gelLibrary.ts';
import { resolveSun } from '../src/core/sun.ts';
import type { PlacedFixture, ProjectData, Wall } from '../src/types.ts';

const GRAD = Math.PI / 180;
const nah = (ist: number, soll: number, text: string, anteil = 0.005) =>
  assert.ok(Math.abs(ist - soll) <= Math.abs(soll) * anteil + 1e-9, `${text}: ${ist} statt ${soll}`);

/** 1000 lx in 5 m Abstand, also 25 000 cd; Feld 30 Grad (10 %), Kern 20 Grad. */
const lampe = (o: Partial<PlacedFixture> = {}, typ: Partial<PlacedFixture['fixture']> = {}): PlacedFixture => ({
  id: 'a', x: 0, y: 0, mountingHeight: 5, aimX: 0, aimY: 0, bodyRotation: 0, dimming: 100, ...o,
  fixture: {
    id: 't', name: 'T', manufacturer: 'X', category: 'profile', wattage: 750, lumens: 10000, beamAngle: 20, fieldAngle: 30,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'ellipsoidal', colorTemp: 3200, weight: 8, mountType: 'clamp',
    photometric: { lux: 1000, distance: 5, beamAngle: 20 }, ...typ,
  } as PlacedFixture['fixture'],
});

// ── 1. Abstand und Einfallswinkel: E = I · cos(eps) / r² ───────────────────
{
  nah(luxFromFixture(lampe(), 0, 0), 1000, 'senkrecht aus 5 m');
  nah(luxFromFixture(lampe({ mountingHeight: 10 }), 0, 0), 250, 'doppelter Abstand, ein Viertel');
  // 60 Grad schraeg: Hoehe 5, Strecke 10, waagrecht 8,66.
  const weit = 10 * Math.sin(60 * GRAD);
  nah(luxFromFixture(lampe({ aimX: weit }), weit, 0), 25000 * Math.cos(60 * GRAD) / 100, '60 Grad Einfall');
  nah(luxFromFixture(lampe({ dimming: 40 }), 0, 0), 400, 'Dimmer 40 %');
  assert.equal(luxFromFixture(lampe({ dimming: 0 }), 0, 0), 0);
}

// ── 2. Feldwinkel, Zoom, Folie ─────────────────────────────────────────────
{
  // Am Rand des Felds steht noch ein Zehntel der Lichtstaerke.
  const rand = 5 * Math.tan(15 * GRAD);
  const cos = Math.cos(15 * GRAD);
  nah(luxFromFixture(lampe(), rand, 0), 0.1 * 25000 * cos / (5 / cos) ** 2, 'Feldrand');
  // Doppelt so weit aufgezogen: gleicher Lichtstrom auf die vierfache Flaeche.
  nah(effectiveFieldAngleDeg(lampe({ currentBeamAngle: 40 })), 60, 'Feld beim Zoomen');
  nah(peakCandela(lampe({ currentBeamAngle: 40 })), 25000 / 4, 'Lichtstaerke beim Zoomen');
  const farbe = gelLibrary.find((g) => g.type === 'CTB' && !g.diffusionLevel)!;
  nah(luxFromFixture(lampe({ gelFilterIds: [farbe.id] }), 0, 0), 1000 * farbe.transmissionFactor, 'Farbfolie');
  const frost = gelLibrary.find((g) => g.diffusionLevel)!;
  const breiter = 1 + 0.8 * frost.diffusionLevel!;
  nah(luxFromFixture(lampe({ gelFilterIds: [frost.id] }), 0, 0), 1000 * frost.transmissionFactor / breiter ** 2, 'Frost macht breiter und dunkler');
}

// ── 3. Ohne Messwert zaehlt der Lichtstrom: ueber alle Richtungen summiert ──
for (const [name, verhaeltnis] of [['rund', 1], ['oval', 2]] as const) {
  const f = lampe({}, { photometric: undefined, beamRatioWH: verhaeltnis });
  // Lichtstrom auf den Boden = Summe E · dA; das Feld ist schmal genug, dass alles ankommt.
  let lumen = 0;
  const n = 200, seite = 10, d = seite / n;
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) lumen += luxFromFixture(f, (i + 0.5) * d - seite / 2, (k + 0.5) * d - seite / 2) * d * d;
  nah(lumen, 10000, `Lichtstrom ${name}`, 0.02);
}

// ── 4. Ovales Feld: 2 zu 1, und es dreht sich mit dem Gehaeuse ─────────────
{
  const oval = (bodyRotation: number) => lampe({ bodyRotation }, { beamRatioWH: 2 });
  nah(luxFromFixture(oval(0), 0, 0.5), luxFromFixture(oval(90), 0.5, 0), 'gedreht');
  // Schmale Seite: derselbe Abfall wie rund beim doppelten Winkel.
  const winkel = Math.atan(0.5 / 5);
  const sigma = 15 * GRAD / Math.sqrt(2 * Math.LN10);
  const cos = Math.cos(winkel);
  nah(luxFromFixture(oval(0), 0, 0.5), 25000 * Math.exp(-((2 * winkel) ** 2) / (2 * sigma ** 2)) * cos ** 3 / 25, 'schmale Seite');
  nah(luxFromFixture(oval(0), 0.5, 0), 25000 * Math.exp(-(winkel ** 2) / (2 * sigma ** 2)) * cos ** 3 / 25, 'breite Seite');
  // Schraeg gestellt laeuft die breite Seite in Zielrichtung. Quer dazu, 0,6 m
  // neben dem Ziel in 5 m · sqrt(2) Abstand, zaehlt der Winkel doppelt.
  const quer = Math.atan(0.6 / Math.hypot(5, 5)), r2 = 50 + 0.36;
  const schraeg = (bodyRotation: number) => luxFromFixture(lampe({ aimY: 5, bodyRotation }, { beamRatioWH: 2 }), 0.6, 5);
  nah(schraeg(0), 25000 * Math.exp(-((2 * quer) ** 2) / (2 * sigma ** 2)) * 5 / r2 ** 1.5, 'schraeg, quer zum Ziel');
  nah(schraeg(90), 25000 * Math.exp(-(quer ** 2) / (2 * sigma ** 2)) * 5 / r2 ** 1.5, 'schraeg, um 90 Grad gedreht');
}

// ── 5. Fluegeltore: jedes schneidet seine Seite, wie in der 3D-Ansicht ─────
{
  // Die Leuchte zielt nach +y, also auf dem Blatt nach unten. Hinter ihr
  // stehend liegt rechts bei −x; das obere Tor schneidet das ferne Licht.
  const ziel = { mountingHeight: 5, aimY: 5 };
  const offen = lampe(ziel);
  const tore = { top: 0, bottom: 0, left: 0, right: 0 };
  const seiten = { right: [-0.9, 5], left: [0.9, 5], top: [0, 6.6], bottom: [0, 3.8] } as const;
  const gegenueber = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' } as const;
  const orte = Object.keys(seiten) as (keyof typeof seiten)[];
  for (const tor of orte) for (const ort of orte) {
    const [x, y] = seiten[ort];
    const anteil = luxFromFixture(lampe({ ...ziel, barnDoors: { ...tore, [tor]: 1 } }), x, y) / luxFromFixture(offen, x, y);
    // Ganz zu heisst: bis zur Mitte. Die beiden anderen Punkte liegen genau auf dieser Kante.
    if (ort === tor) assert.ok(anteil < 0.02, `Tor ${tor} laesst auf seiner Seite ${anteil} durch`);
    else if (ort === gegenueber[tor]) assert.ok(anteil > 0.98, `Tor ${tor} schneidet gegenueber bei ${ort}: ${anteil}`);
    else nah(anteil, 0.5, `Tor ${tor} bei ${ort}`, 0.05);
  }
  const kante = Math.hypot(5, 5) * Math.tan(7.5 * GRAD);
  nah(luxFromFixture(lampe({ ...ziel, barnDoors: { ...tore, left: 0.5 } }), kante, 5) / luxFromFixture(offen, kante, 5), 0.5, 'Kante des halb geschlossenen Tors');

  // Senkrecht nach unten liegt oben bei −y und rechts bei +x. 90 Grad im
  // Uhrzeigersinn, wie im MVR-Export: rechts zeigt dann nach +y, oben nach +x.
  const { right, up } = beamFrame(lampe({ bodyRotation: 90 }));
  [...right, ...up].forEach((wert, i) => nah(wert + 1, [0, 1, 0, 1, 0, 0][i] + 1, `Achse ${i} nach 90 Grad`));
  // Und genauso dreht das ovale Feld (Fall 4): seine breite Seite laeuft mit `right` mit.
  const oval = lampe({ bodyRotation: 30 }, { beamRatioWH: 2 });
  const an = (w: number) => luxFromFixture(oval, 0.5 * Math.cos(w * GRAD), 0.5 * Math.sin(w * GRAD));
  assert.ok(an(30) > an(60) && an(30) > an(0) && an(120) < an(90), 'das ovale Feld dreht andersherum als die Tore');
}

// ── 6. Wand und Podest: dieselbe Rechnung, andere Flaeche ──────────────────
{
  const f = lampe({ mountingHeight: 5, aimY: 5 });
  // Auf der Achse, 2,5 m hoch: Strecke halb so lang, Wand steht 45 Grad im Strahl.
  const r2 = (2.5 * Math.SQRT2) ** 2;
  nah(surfaceLux([f], 0, 2.5, 2.5, 0, -1, 0), 25000 * Math.SQRT1_2 / r2, 'Wand auf der Achse');
  assert.equal(surfaceLux([f], 0, 2.5, 2.5, 0, 1, 0), 0, 'die Rueckseite bleibt dunkel');
  nah(surfaceLux([f], 0, 2.5, 2.5, 0, 1, 0, true), 25000 * Math.SQRT1_2 / r2, 'von beiden Seiten');
  nah(surfaceLux([f], 1, 4, 0, 0, 0, 1), luxFromFixture(f, 1, 4), 'am Boden gleich der Farbkarte');
  assert.equal(surfaceLux([{ ...f, hidden: true }], 0, 2.5, 2.5, 0, -1, 0), 0, 'stumme Leuchte');
  // Ein ovales Feld bleibt an Wand, Person und Messpunkt oval. Vorher rechnete
  // nur der Boden so; daneben stand an der Person das Fuenfzigfache.
  const oval = lampe({ mountingHeight: 4, aimX: 3, bodyRotation: 20 }, { beamRatioWH: 2, photometric: undefined });
  for (const [x, y] of [[3, 0], [4, 0.5], [3, 1], [2, -1.5]]) nah(surfaceLux([oval], x, y, 0, 0, 0, 1), luxFromFixture(oval, x, y), `oval bei ${x}/${y}`);
}

// ── 7. Licht von der Wand: diffuse Flaeche, einmal zurueck ─────────────────
{
  const wand = { id: 'w', x1: -0.1, y1: 4, x2: 0.1, y2: 4, height: 0.2, reflectance: 0.5, color: '#fff', label: '' } as Wall;
  const f = lampe({ mountingHeight: 3, aimY: 4 });
  const flaechen = precomputeSurfaceSamples([wand], [], [f]);
  assert.equal(flaechen.length, 1);
  const einfall = surfaceLux([f], 0, 4, 0.1, 0, -1, 0);
  // E = rho · Ein / pi · cos · cos · A / r²
  const r2 = 1 + 0.1 ** 2, r = Math.sqrt(r2);
  nah(wallBounceAt(flaechen, 0, 3), 0.5 * einfall / Math.PI * (1 / r) * (0.1 / r) * 0.04 / r2, 'Rueckwurf');
  assert.equal(precomputeSurfaceSamples([{ ...wand, reflectance: 0 }], [], [f]).length, 0, 'schwarze Wand');
  // Eine stumme Leuchte wirft auch nichts zurueck.
  assert.equal(wallBounceAt(precomputeSurfaceSamples([wand], [], [{ ...f, hidden: true }]), 0, 3), 0, 'stumme Leuchte an der Wand');
}

// ── 8. Sonne durch das Fenster ─────────────────────────────────────────────
{
  // Sonne 45 Grad hoch aus −y; Wand 3 m hoch bei y = 0, Fenster von 1 bis 2 m Hoehe.
  const sonne = { dir: { x: 0, y: -1 }, altitude: 45 * GRAD, lux: 50000 };
  const wand = { id: 'w', x1: -5, y1: 0, x2: 5, y2: 0, height: 3, reflectance: 0.5, color: '#fff', label: '',
    windows: [{ id: 'f', start: 4, width: 2, sill: 1, top: 2, transmittance: 0.8, tint: '#fff' }] } as Wall;
  nah(sunLuxAt(0, 1.5, sonne, [wand]), 40000, 'durch die Scheibe');
  assert.equal(sunLuxAt(0, 0.5, sonne, [wand]), 0, 'unter dem Fenster Schatten');
  assert.equal(sunLuxAt(3, 1.5, sonne, [wand]), 0, 'neben dem Fenster Schatten');
  nah(sunLuxAt(0, 3.5, sonne, [wand]), 50000, 'ueber die Wand hinweg');
  // Farbkarte, Statuszeile und Messpunkt rechnen am Boden mit derselben Funktion.
  const f = lampe({ y: 2 });
  nah(floorLight([f], [wand], [], sonne)(0, 1.5), luxFromFixture(f, 0, 1.5) + wallBounceAt(precomputeSurfaceSamples([wand], [], [f]), 0, 1.5) + 40000, 'Leuchte, Rueckwurf und Sonne');
  nah(floorLight([], [], [], { ...sonne, skyLux: 9000 })(0, 0), 59000, 'im Freien kommt der Himmel dazu');
  const karte = quellcode('zeichenflaeche');
  assert.match(karte, /luxAt = useMemo\(\(\) => floorLight\(fixtures, walls, ceilings, sun\)/, 'die Statuszeile rechnet anders als die Farbkarte');
  assert.match(karte, /onCursorLux\(luxAt\(wx, wy\)\)/);
  assert.match(quellcode('szene3d'), /cb\(floorLight\(lit, d\.walls, d\.ceilings, d\.sun\)\(p\.x, p\.z\)\)/, '3D zeigt am Boden eine andere Zahl als 2D');
  const szene = quellcode('szene3d');
  assert.match(szene, /frame = beamFrame\(f\)/, 'die Tore in 3D haben wieder ein eigenes Bezugssystem');
  assert.match(szene, /axis = \(\[x, y, z\][^=]*=> new THREE\.Vector3\(x, z, y\)/, 'Plan nach 3D: x, Hoehe, y');
  for (const [tor, achse] of [['top', 'U'], ['bottom', 'U.clone().negate()'], ['right', 'R'], ['left', 'R.clone().negate()']]) {
    assert.ok(szene.includes(`addFlap(bd.${tor} || 0, ${achse},`), `3D: das Tor ${tor} sitzt nicht an seiner Seite`);
  }
}

// ── 9. Der Rechenweg im Eigenschaftenfeld ergibt die Zahl der Farbkarte ────
{
  const f = lampe({ aimX: 1, aimY: 4, dimming: 70, currentBeamAngle: 26, barnDoors: { top: 0.3, bottom: 0, left: 0, right: 0.4 } });
  for (const [x, y] of [[1, 4], [1.5, 3.2], [0, 5]]) nah(explainLux(f, x, y).lux, luxFromFixture(f, x, y), `Rechenweg bei ${x}/${y}`);
}

// ── 10. Drei ganze Plaene ──────────────────────────────────────────────────
const schreiben = process.argv.includes('--schreiben');
const ordner = new URL('./browser/fixtures/', import.meta.url);
let punkte = 0;
for (const name of ['talk', 'hall', 'daylight']) {
  const plan = JSON.parse(readFileSync(new URL(`${name}.lightplan.json`, ordner), 'utf8')) as ProjectData;
  const waende = plan.walls ?? [], decken = plan.ceilings ?? [];
  const sonne = resolveSun(plan.sun);
  const { data } = computeHeatMap(plan.fixtures, 0, 0, 12, 10, 12, 10, waende, decken, sonne);
  const amBoden = floorLight(plan.fixtures, waende, decken, sonne);
  // Zeile fuer Zeile: aus der Farbkarte wird sonst nur ein Pruefwert, den niemand lesen kann.
  const rund = (n: number) => Number(n.toPrecision(5));
  const ist = {
    heatmap: Array.from({ length: 10 }, (_, y) => Array.from(data.slice(y * 12, y * 12 + 12), rund)),
    // Kopfhoehe, Blick zu −y: was an einer Person ankommt.
    person: plan.persons.map((p) => rund(surfaceLux(plan.fixtures, p.x, p.y, 1.6, 0, -1, 0))),
    statuszeile: [[4.5, 5], [6, 6], [8, 6.5], [5.5, 3]].map(([x, y]) => ({ x, y, lux: rund(amBoden(x, y)) })),
  };
  const datei = new URL(`${name}.soll.json`, ordner);
  if (schreiben) { writeFileSync(datei, JSON.stringify(ist).replaceAll('],[', '],\n[') + '\n'); console.log(`geschrieben: ${name}.soll.json`); continue; }
  const soll = JSON.parse(readFileSync(datei, 'utf8')) as typeof ist;
  ist.heatmap.forEach((zeile, y) => zeile.forEach((lux, x) => { nah(lux, soll.heatmap[y][x], `${name}: Farbkarte Feld ${x}/${y}`, 0.001); punkte++; }));
  assert.equal(soll.person.length, ist.person.length);
  ist.person.forEach((lux, i) => { nah(lux, soll.person[i], `${name}: Person ${i + 1}`, 0.001); punkte++; });
  ist.statuszeile.forEach((p, i) => { nah(p.lux, soll.statuszeile[i].lux, `${name}: Punkt ${p.x}/${p.y}`, 0.001); punkte++; });
}
console.log(`✓ Lichtrechnung: neun Rechenfaelle von Hand, ${punkte} Werte aus drei Plaenen unveraendert`);
