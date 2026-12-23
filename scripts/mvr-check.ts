// Headless-Check fuer den MVR-Export (GeneralSceneDescription.xml).
// Lauf: `npm run mvr:check`  (node --experimental-strip-types).
//
// Prueft die Fixture-Typ-Identitaet: Instanzen desselben Fixture-Typs teilen
// sich dieselbe <FixtureTypeId>, verschiedene Typen bekommen verschiedene Ids
// (1-basiert, keine konstante 0 mehr), und jede Instanz traegt ein eindeutiges
// uuid. Dazu die Lage im Raum (rechtshaendig, Strahl trifft den Zielpunkt) und
// die Felder gegen die Spezifikation, MVR 1.6 (github.com/mvrdevelopment/spec,
// mvr-spec.md, Stand 81a5e8e).
import assert from 'node:assert/strict';
import type { Fixture, PlacedFixture } from '../src/types.ts';
import { aimFromPanTilt } from '../src/core/dmxLive.ts';
import { buildMvr, buildSceneDescription, mvrDuplicateChannelCount } from '../src/core/mvrExport.ts';

const mkType = (id: string, name: string): Fixture => ({
  id, name, manufacturer: 'ETC',
  category: 'spot', wattage: 750, lumens: 12000,
  beamAngle: 26, fieldAngle: 36, beamShape: 'round', beamRatioWH: 1,
  lensType: 'ellipsoidal', colorTemp: 3200, weight: 8, mountType: 'clamp',
  dmxChannels: 1,
} as Fixture);

const s4 = mkType('etc-s4-26', 'Source Four 26');
const fresnel = mkType('etc-fresnel-1kw', 'Fresnel 1kW');

const place = (id: string, fixture: Fixture, ch: number): PlacedFixture => ({
  id, fixture, x: ch, y: 2, mountingHeight: 6,
  aimX: ch, aimY: 0, bodyRotation: 0, dimming: 100,
  channel: ch, universe: 1, dmxAddress: ch,
} as PlacedFixture);

// Rig: S4, Fresnel, S4 — die beiden S4 teilen den Typ, der Fresnel ist eigen.
const fixtures = [
  place('a', s4, 1),
  place('b', fresnel, 2),
  place('c', s4, 3),
];

const xml = buildSceneDescription(fixtures, [], 'Testplan');
assert.equal(mvrDuplicateChannelCount(fixtures), 0);
const shared = [place('d1', s4, 7), place('d2', fresnel, 7), place('d3', s4, 7), place('d4', s4, 9), place('d5', fresnel, 9), place('single', s4, 3), place('bad1', s4, -1), place('bad2', s4, -1)];
assert.equal(mvrDuplicateChannelCount(shared), 5, 'count every fixture in a valid duplicate channel group, not groups or invalid channels');
const sharedXml = buildSceneDescription(shared, [], 'Duplicate channels');
assert.deepEqual([...sharedXml.matchAll(/<FixtureIDNumeric>(\d+)<\/FixtureIDNumeric>/g)].map((m) => Number(m[1])), [7, 7, 7, 9, 9, 3, 10, 11], 'preserve duplicate exported IDs and assign free IDs to invalid channels');


const typeIds = [...xml.matchAll(/<FixtureTypeId>(\d+)<\/FixtureTypeId>/g)].map((m) => Number(m[1]));
assert.equal(typeIds.length, 3, 'drei Fixtures → drei FixtureTypeId-Eintraege');

// (1) gleicher Typ → gleiche Id
assert.equal(typeIds[0], typeIds[2], 'beide Source Four teilen dieselbe FixtureTypeId');
// (2) verschiedener Typ → verschiedene Id
assert.notEqual(typeIds[0], typeIds[1], 'Source Four und Fresnel unterscheiden sich');
// (3) 1-basiert, kein konstantes 0 mehr
assert.ok(typeIds.every((n) => n >= 1), 'FixtureTypeId ist 1-basiert (nie 0)');
assert.deepEqual([...new Set(typeIds)].sort(), [1, 2], 'Typ-Ids sind fortlaufend ab 1');

// (4) jede Instanz hat ein eindeutiges uuid
const uuids = [...xml.matchAll(/<Fixture name="[^"]*" uuid="([^"]+)"/g)].map((m) => m[1]);
assert.equal(uuids.length, 3, 'drei Fixture-uuids');
assert.equal(new Set(uuids).size, 3, 'alle Fixture-uuids sind eindeutig');

console.log('✓ MVR FixtureTypeId-Identitaet ok (S4↔S4 gleich, Fresnel eigen, 1-basiert, uuids eindeutig)');

// ── ADR-005, Regel 3: der MVR-Export verschweigt die Traversen nicht ─────────
//
// `buildSceneDescription` nimmt eine Traversen-Liste entgegen und schreibt
// nichts davon — der Parameter heisst deshalb `_trusses`. Das ist als Grenze
// vertretbar (MVR ist ein reiner Ausgabeweg, es gibt keinen Importer, lights
// eigene Traversen bleiben in der Projektdatei). Nicht vertretbar war die
// Zusage darueber: die Oberflaeche bewarb „Rig mit Positionen & Patch", und
// die Traverse IST das Rig.
//
// Dieser Check haelt fest, was die Datei WIRKLICH enthaelt, damit die Zusage
// nicht wieder auseinanderlaeuft.
{
  const withTruss = buildSceneDescription(
    [] as never,
    [{ id: 't1', x1: 0, y1: 0, x2: 5, y2: 0, height: 6 }] as never,
    'Testanlage',
  );
  assert.ok(!/Truss/i.test(withTruss), 'die Szene behauptet keine Traverse');
  assert.ok(
    withTruss.includes('<ChildList>'),
    'die Szene bleibt strukturell gueltig, auch ohne Traversen',
  );
  console.log('✓ ADR-005: der MVR-Export erfindet keine Traversen-Geometrie');
}

// ── Lage im Raum: die Buehne steht nicht gespiegelt ──────────────────────────
//
// „Node Definition: Matrix": rechtshaendig, z nach oben, 1 Einheit = 1 mm, vier
// Zeilen u, v, w, o. GDTF, „Geometry Type Beam": „emits its light into negative
// Z direction" — der Strahl geht entlang −w. Der Plan ist dagegen mit z nach
// oben LINKShaendig: x nach rechts, y nach unten. Bis providerVersion 1.0 ging
// y unveraendert in die Datei, und jedes andere Programm zeigte die Buehne
// spiegelverkehrt.
type V3 = [number, number, number];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nah = (a: number, b: number, eps: number, was: string): void =>
  assert.ok(Math.abs(a - b) <= eps, `${was}: erwartet ${b}, war ${a}`);

interface Achsen { u: V3; v: V3; w: V3; o: V3 }
const matrizenIn = (text: string): Achsen[] =>
  [...text.matchAll(/<Matrix>([^<]*)<\/Matrix>/g)].map((m) => {
    const g = [...m[1].matchAll(/\{([^{}]*)\}/g)].map((r) => r[1].split(',').map(Number));
    assert.ok(g.length === 4 && g.every((r) => r.length === 3 && r.every(Number.isFinite)), `keine 4x3-Matrix: ${m[1]}`);
    return { u: g[0] as V3, v: g[1] as V3, w: g[2] as V3, o: g[3] as V3 };
  });

const haenge = (id: string, x: number, y: number, h: number, aimX: number, aimY: number): PlacedFixture =>
  ({ ...place(id, s4, 1), x, y, mountingHeight: h, aimX, aimY });

/** Was fuer JEDE Lampe gilt: Lage, rechtshaendiges Achsenkreuz, Strahl trifft. */
const pruefeLampe = (f: PlacedFixture, m: Achsen): void => {
  const was = `${f.id} (${f.x}/${f.y}/${f.mountingHeight} → ${f.aimX}/${f.aimY})`;
  const ort: V3 = [f.x * 1000, -f.y * 1000, f.mountingHeight * 1000];
  ort.forEach((n, i) => nah(m.o[i], n, 1e-3, `${was}: Ort, Achse ${'xyz'[i]}`));
  for (const [name, a] of [['u', m.u], ['v', m.v], ['w', m.w]] as const) nah(dot(a, a), 1, 1e-5, `${was}: Laenge von ${name}`);
  nah(dot(m.u, m.v), 0, 1e-5, `${was}: u steht nicht senkrecht auf v`);
  nah(dot(m.v, m.w), 0, 1e-5, `${was}: v steht nicht senkrecht auf w`);
  nah(dot(m.w, m.u), 0, 1e-5, `${was}: w steht nicht senkrecht auf u`);
  nah(dot(cross(m.u, m.v), m.w), 1, 1e-5, `${was}: Determinante (−1 waere gespiegelt, 0 entartet)`);
  // „Y-up" (GDTF, Beam): v zeigt nach oben. Bei steilem Strahl gibt es kein
  // Oben mehr; dort haengt die Lampe unverdreht, v zeigt vom Publikum weg.
  if (m.w[2] > 0.99) assert.ok(m.v[1] > 0.98, `${was}: steile Lampe haengt verdreht`);
  else assert.ok(m.v[2] > 0, `${was}: die Lampe steht auf dem Kopf`);

  const strahl: V3 = [-m.w[0], -m.w[1], -m.w[2]];
  const weg = minus([f.aimX * 1000, -f.aimY * 1000, 0], ort);
  const weite = Math.hypot(...weg);
  if (weite < 1e-3) return; // kein Ziel, keine Richtung
  nah(dot(strahl, weg), weite, 0.01 + weite * 1e-5, `${was}: der Strahl geht nicht zum Zielpunkt`);
  assert.ok(Math.hypot(...cross(strahl, weg)) < 0.1, `${was}: der Strahl verfehlt den Zielpunkt um ${Math.hypot(...cross(strahl, weg))} mm`);
};

{
  // Vier Punkte, an denen sich links/rechts UND vorn/hinten unterscheiden.
  // Im Plan steht die Buehne oben (kleines y), das Publikum sitzt unten.
  const rig = [
    haenge('hinten-links', 2, 1, 6, 4, 3),
    haenge('hinten-rechts', 9, 1, 5, 6, 3),
    haenge('vorn-rechts', 9, 12, 7, 6, 4),
    haenge('vorn-links', 2, 12, 7, 4, 4),
  ];
  const m = matrizenIn(buildSceneDescription(rig, [], 'Lage'));
  assert.equal(m.length, 4);

  // Ohne Rechnung aus dem Export: wer im Publikum sitzt und zur Buehne schaut,
  // hat die Lampe, die im Plan links haengt, zu seiner Linken. Die rechte Hand
  // ist in einem rechtshaendigen Raum mit z nach oben Blick × oben.
  const [hl, hr, vr, vl] = m.map((a) => a.o);
  const blick = minus([(hl[0] + hr[0]) / 2, (hl[1] + hr[1]) / 2, 0], [(vl[0] + vr[0]) / 2, (vl[1] + vr[1]) / 2, 0]);
  const rechteHand = cross(blick, [0, 0, 1]);
  assert.ok(dot(minus(vr, vl), rechteHand) > 0, 'vorn sind links und rechts vertauscht — die Buehne steht gespiegelt in der Datei');
  assert.ok(dot(minus(hr, hl), rechteHand) > 0, 'hinten sind links und rechts vertauscht — die Buehne steht gespiegelt in der Datei');
  rig.forEach((f, i) => pruefeLampe(f, m[i]));

  // Im GDTF-Raum zeigt +y in den Monitor hinein, also vom Publikum weg.
  assert.ok(hl[1] > vl[1], 'hinten liegt in der Datei nicht bei groesserem y');
  console.log('✓ MVR-Lage: links bleibt links, vorn bleibt vorn, Determinante +1, Strahl trifft den Zielpunkt');
}

{
  // Grenzfaelle: genau senkrecht, genau waagrecht (Lampe am Boden, Ziel am
  // Boden, vier Richtungen) und Ziel gleich Standort.
  const rig = [
    haenge('senkrecht', 5, 5, 6, 5, 5),
    haenge('waagrecht-rechts', 3, 5, 0, 7, 5),
    haenge('waagrecht-links', 3, 5, 0, -1, 5),
    haenge('waagrecht-vorn', 3, 5, 0, 3, 9),
    haenge('waagrecht-hinten', 3, 5, 0, 3, 1),
    haenge('ohne-ziel', 4, 4, 0, 4, 4),
  ];
  // Fast senkrecht, ringsum und ueber die Grenze hinweg, an der die
  // Hilfsachse wechselt.
  for (const r of [1e-9, 1e-6, 1e-4, 0.01, 0.5, 0.84, 0.86, 1.5]) {
    for (let grad = 0; grad < 360; grad += 45) {
      const a = grad * Math.PI / 180;
      rig.push(haenge(`fast-senkrecht-${r}-${grad}`, 5, 5, 6, 5 + r * Math.cos(a), 5 + r * Math.sin(a)));
    }
  }
  const text = buildSceneDescription(rig, [], 'Grenzfaelle');
  assert.doesNotMatch(text, /NaN|Infinity|null|undefined/);
  const m = matrizenIn(text);
  assert.equal(m.length, rig.length);
  rig.forEach((f, i) => pruefeLampe(f, m[i]));
  // Senkrecht heisst: haengend, unverdreht. Ohne Ziel gilt dieselbe Lage.
  for (const i of [0, 5]) assert.deepEqual([m[i].u, m[i].v, m[i].w], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], `${rig[i].id}: nicht die Grundstellung`);
  for (const i of [1, 2, 3, 4]) nah(m[i].w[2], 0, 1e-9, `${rig[i].id}: der Strahl ist nicht waagrecht`);
  console.log(`✓ MVR-Lage: senkrecht, waagrecht, ohne Ziel und ${rig.length - 6} fast senkrechte Lampen entarten nicht`);
}

{
  // Die Nummer ist das Erkennungszeichen: Leser (der Shading-Simulator von
  // lz-scopes) drehen Dateien von „LightPlanner" 1.0 selbst um. Truege eine
  // richtige Datei dieselbe Nummer, stuende sie dort wieder gespiegelt.
  const kopf = /<GeneralSceneDescription ([^>]*)>/.exec(xml)?.[1] ?? '';
  assert.match(kopf, /provider="LightPlanner"/);
  assert.match(kopf, /providerVersion="1\.2"/, 'providerVersion 1.0 bedeutet „y gespiegelt", 1.1 „Fuss der Moving Heads gekippt"');
  console.log('✓ MVR: providerVersion 1.2 unterscheidet die richtige von den beiden aelteren Fassungen');
}

// ── Moving Heads: der Fuss haengt gerade, das Ziel steht daneben ─────────────
//
// Bis 1.1 stand auch bei ihnen die Richtung zum Zielpunkt in der Matrix. Das ist
// die Lage des ganzen Geraets: der Fuss hing schraeg, und jede Bewegung am Pult
// ging von dort aus. Gerechnet wird hier wie ein Visualisierer: Pan um +z, Tilt
// um +x, Strahl nach −z, danach die Matrix aus der Datei.
{
  const kopf = { ...s4, id: 'spot', name: 'Spot', category: 'moving-spot' } as Fixture;
  const bei = (id: string, x: number, y: number, h: number, aimX: number, aimY: number, bodyRotation: number): PlacedFixture =>
    ({ ...haenge(id, x, y, h, aimX, aimY), fixture: kopf, bodyRotation });
  const rig = [bei('a', 0, 0, 6, 4, 3, 0), bei('b', 3, -2, 5, 1, 4, 90), bei('c', 2, 2, 7, 2, 2, 217)];
  const text = buildSceneDescription(rig, [], 'Koepfe', 'p1');
  const lampen = [...text.matchAll(/<Fixture [\s\S]*?<\/Fixture>/g)].map(([x]) => x);
  const punkte = new Map([...text.matchAll(/<FocusPoint name="[^"]*" uuid="([^"]+)">([\s\S]*?)<\/FocusPoint>/g)].map((m) => [m[1], m[2]]));
  assert.equal(lampen.length, 3); assert.equal(punkte.size, 3, 'je Moving Head ein Zielpunkt mit eigener UUID');

  const g = Math.PI / 180;
  const drehe = (m: Achsen, p: V3): V3 => [0, 1, 2].map((i) => p[0] * m.u[i] + p[1] * m.v[i] + p[2] * m.w[i]) as V3;
  rig.forEach((f, i) => {
    const m = matrizenIn(lampen[i])[0];
    assert.deepEqual(m.w, [0, 0, 1], `${f.id}: der Fuss haengt schraeg`);
    nah(dot(cross(m.u, m.v), m.w), 1, 1e-5, `${f.id}: Determinante`);
    assert.deepEqual(m.o, [f.x * 1000, 0 - f.y * 1000, f.mountingHeight * 1000]);
    const punkt = punkte.get(/<Focus>([^<]+)<\/Focus>/.exec(lampen[i])?.[1] ?? '');
    assert.ok(punkt, `${f.id}: <Focus> zeigt auf keinen Zielpunkt der Datei`);
    assert.match(punkt, /<Geometries\/>/, 'Geometries ist im FocusPoint Pflicht');
    assert.deepEqual(matrizenIn(punkt)[0].o, [f.aimX * 1000, 0 - f.aimY * 1000, 0], `${f.id}: Zielpunkt`);
    // Pan und Tilt landen im anderen Programm dort, wo der Planer sie zeigt.
    for (const [pan, tilt] of [[0, 30], [90, 45], [-60, 20], [200, 50]]) {
      const [p, t] = [pan * g, tilt * g];
      const s = drehe(m, [-Math.sin(p) * Math.sin(t), Math.cos(p) * Math.sin(t), -Math.cos(t)]);
      const k = (f.mountingHeight * 1000) / -s[2];
      const soll = aimFromPanTilt(f, pan, tilt);
      nah(m.o[0] + s[0] * k, soll.aimX * 1000, 0.1, `${f.id}, Pan ${pan}, Tilt ${tilt}: x`);
      nah(-(m.o[1] + s[1] * k), soll.aimY * 1000, 0.1, `${f.id}, Pan ${pan}, Tilt ${tilt}: y`);
    }
  });
  assert.equal(buildSceneDescription(rig, [], 'Koepfe', 'p1'), text, 'die Zielpunkte haben keine feste UUID');
  assert.ok(!/Focus/.test(xml), 'eine konventionelle Lampe bekam einen Zielpunkt');
  const { category: _weg, ...ohneKategorie } = kopf;
  assert.ok(!/Focus/.test(buildSceneDescription([{ ...rig[0], fixture: ohneKategorie as Fixture }], [], 'Alt')), 'ohne Kategorie bricht der Export ab');
  console.log('✓ MVR: Moving Heads haengen gerade, das Ziel steht als FocusPoint daneben, Pan und Tilt treffen wie im Plan');
}

// ── Felder von <Fixture> gegen Tabelle 26 der Spezifikation ──────────────────
{
  const feld = (text: string, name: string): string[] => [...text.matchAll(new RegExp(`<${name}>([^<]*)</${name}>`, 'g'))].map((m) => m[1]);
  const rigMit = (unitNumber: string | undefined, extra: Partial<PlacedFixture> = {}): string =>
    buildSceneDescription([{ ...place('a', s4, 7), unitNumber, ...extra }], [], 'Felder');

  // UnitNumber: „Integer", genau einmal. Der Planer laesst Text zu („F1"), und
  // ein Leser, der die Zahl liest, verwirft daran die ganze Datei (pymvr: int()).
  // Ohne eine eindeutige Zahl steht 0 da, wie im Beispiel der Spezifikation,
  // und nicht die Kanalnummer (hier 7): die hat niemand als Unit eingetragen.
  for (const [eingabe, soll] of [
    ['12', '12'], ['F1', '1'], ['12a', '12'], ['  3 ', '3'],
    ['1.2', '0'], ['LX1-5', '0'], ['Links', '0'], ['', '0'], ['  ', '0'], [undefined, '0'], ['0', '0'],
    ['99999999999999999999999', '0'],
  ] as const) assert.deepEqual(feld(rigMit(eingabe), 'UnitNumber'), [soll], `UnitNumber aus ${JSON.stringify(eingabe)}`);
  for (const label of ['F1', 'Links', 'LX1-5']) {
    assert.ok(rigMit(label).includes(`<Fixture name="${label} Source Four 26"`), 'der geschriebene Name der Lampe ging verloren');
  }

  // FixtureIDNumeric: „Integer", Anzahl 1 — der Zahlenteil der FixtureID (Anhang A).
  assert.deepEqual(feld(rigMit('F1'), 'FixtureID'), ['7']);
  assert.deepEqual(feld(rigMit('F1'), 'FixtureIDNumeric'), ['7'], 'FixtureIDNumeric fehlt');
  assert.deepEqual(feld(rigMit('F1', { channel: undefined }), 'FixtureIDNumeric'), ['1']);

  // GDTFMode: „has to match the name of a DMXMode in the GDTF file". Kommt der
  // Modus aus einer GDTF-Datei, ist der Name bekannt.
  const modi = (origin: 'gdtf' | 'manual') => ({ ...s4, dmxModes: [
    { id: 'a', name: 'Basic <8 bit>', channels: 8, origin },
    { id: 'b', name: 'Extended', channels: 16, origin },
  ] });
  const modus = (fixture: Fixture, dmxModeId?: string): string[] => feld(rigMit('1', { fixture, dmxModeId }), 'GDTFMode');
  assert.deepEqual(modus(modi('gdtf'), 'a'), ['Basic &lt;8 bit&gt;']);
  assert.deepEqual(modus(modi('gdtf'), 'b'), ['Extended']);
  // Nicht gewaehlt oder nicht aus einer GDTF-Datei: kein erfundener Bezug.
  assert.deepEqual(modus(modi('gdtf')), ['Default']);
  assert.deepEqual(modus(modi('manual'), 'a'), ['Default']);

  // Address: absolut, ab 1, 512 je Universe.
  assert.match(rigMit('1', { universe: 1, dmxAddress: 1 }), /<Address break="0">1<\/Address>/);
  assert.match(rigMit('1', { universe: 2, dmxAddress: 1 }), /<Address break="0">513<\/Address>/);
  assert.match(rigMit('1', { universe: 3, dmxAddress: 512 }), /<Address break="0">1536<\/Address>/);
  // Was eingetragen ist, gilt, auch ohne Fussabdruck: die konventionelle Lampe
  // am Dimmer, und das Geraet mit mehreren Modi, bei dem noch keiner gewaehlt ist.
  const adresse = (fixture: Fixture): string | undefined =>
    /<Address break="0">(\d+)</.exec(rigMit('1', { fixture, universe: 2, dmxAddress: 5 }))?.[1];
  assert.equal(adresse({ ...s4, dmxChannels: 0 }), '517', 'die Adresse der Dimmerlampe ging verloren');
  assert.equal(adresse(modi('manual')), '517', 'die Adresse ging verloren, weil kein Modus gewaehlt ist');

  // Function: „The name of the purpose this Fixture has." Ohne Zweck kein Feld.
  assert.deepEqual(feld(rigMit('1', { purpose: ' Front <warm> ' }), 'Function'), ['Front &lt;warm&gt;']);
  for (const leer of [undefined, '', '  ']) assert.deepEqual(feld(rigMit('1', { purpose: leer }), 'Function'), []);

  // XML 1.0 kennt keine Steuerzeichen, auch nicht maskiert: eines davon im
  // Namen, und kein Leser oeffnet die Datei.
  const krumm = buildSceneDescription(
    [{ ...place('a', { ...s4, name: 'S4\u0000\u000b \ud800Ä😀' }, 1), unitNumber: '1\u0007' }], [], 'Show\u001b\ufffe');
  assert.match(krumm, /<Fixture name="1 S4 Ä😀"/);
  assert.match(krumm, /<Layer name="Show"/);
  assert.equal(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(krumm), false, 'in XML verbotene Zeichen in der Datei');
  console.log('✓ MVR-Felder: UnitNumber und FixtureIDNumeric sind Zahlen, GDTFMode kennt den Modus, eingetragene Adressen und der Zweck stehen in der Datei, nur erlaubte Zeichen');
}

// ── Nichts erfinden: Adresse und Fixture-ID ──────────────────────────────────
//
// Fehlte die Adresse oder der Kanal, stand die Nummer in der Liste an ihrer
// Stelle. Die vierte Lampe lag damit auf Adresse 4, auch wenn dort laengst eine
// andere haengt, und der Datei sah man nicht an, dass es keine Angabe ist.
{
  interface Eintrag { adressen: string[]; behaelter: number; id: string; numerisch: string }
  const lies = (fs: PlacedFixture[]): Eintrag[] =>
    [...buildSceneDescription(fs, [], 'Patch').matchAll(/<Fixture [\s\S]*?<\/Fixture>/g)].map(([x]) => ({
      adressen: [...x.matchAll(/<Address\b[^>]*>([^<]*)</g)].map((m) => m[1]),
      behaelter: x.match(/<Addresses\b/g)?.length ?? 0,
      id: /<FixtureID>([^<]*)</.exec(x)?.[1] ?? 'fehlt',
      numerisch: /<FixtureIDNumeric>([^<]*)</.exec(x)?.[1] ?? 'fehlt',
    }));
  const lampe = (id: string, extra: Partial<PlacedFixture>): PlacedFixture =>
    ({ ...place(id, s4, 1), channel: undefined, universe: undefined, dmxAddress: undefined, ...extra });

  // „Addresses: 0 or 1" (Tabelle 26). Ungepatcht heisst: das Element fehlt ganz.
  // Eine 0, wie Vectorworks sie schreibt, und ein leeres <Address> liest pymvr
  // als Adresse 1; das waere wieder eine erfundene.
  const patch: Array<[string, Partial<PlacedFixture>, string | null]> = [
    ['ungepatcht', {}, null],
    ['nur Universe', { universe: 2 }, null],
    ['nur Adresse', { dmxAddress: 7 }, null],
    ['gepatcht', { universe: 2, dmxAddress: 7 }, '519'],
    // Was es nicht gibt, wird nicht verrechnet: 1/600 waere sonst 2/88.
    ['Adresse 0', { universe: 1, dmxAddress: 0 }, null],
    ['Adresse 513', { universe: 1, dmxAddress: 513 }, null],
    ['Universe 0', { universe: 0, dmxAddress: 5 }, null],
    ['Universe 63999', { universe: 63999, dmxAddress: 1 }, '32766977'],
    ['Universe 64000', { universe: 64000, dmxAddress: 1 }, null],
    ['keine ganze Zahl', { universe: 1, dmxAddress: 1.5 }, null],
  ];
  const gelesen = lies(patch.map(([id, extra]) => lampe(id, extra)));
  assert.equal(gelesen.length, patch.length);
  patch.forEach(([was, , soll], i) => {
    assert.deepEqual(gelesen[i].adressen, soll == null ? [] : [soll], `${was}: Adresse in der Datei`);
    assert.equal(gelesen[i].behaelter, soll == null ? 0 : 1, `${was}: <Addresses>`);
  });

  // Ohne Kanal: eine Nummer, die kein Kanal im Plan traegt. Lampe 2 und 5
  // haetten ihre Listennummer bekommen, und die 2 und die 5 sind vergeben.
  const kanaele = [5, undefined, 2, 40, undefined, 40];
  const ids = lies(kanaele.map((channel, i) => lampe(`k${i}`, { channel })));
  // Die 40 steht zweimal im Plan, also auch zweimal in der Datei.
  assert.deepEqual(ids.map((e) => e.id), ['5', '41', '2', '40', '42', '40']);
  assert.deepEqual(ids.map((e) => e.numerisch), ids.map((e) => e.id), 'FixtureID und FixtureIDNumeric laufen auseinander');
  // Kanal 0 ist eingetragen und bleibt. Was keine ganze Zahl ab 0 ist, passt
  // nicht in das Feld: aus 1.5 wuerde 1, und das ist die Nachbarlampe. Ab 1e9
  // waere dahinter nichts mehr frei, und ab 1e21 stuende „1e+21" in der Datei,
  // woran pymvr die ganze Datei verwirft.
  for (const [eingetragen, soll] of [
    [[0, undefined], ['0', '1']],
    [[1, 1.5, 40.7, -0.5, -3, undefined], ['1', '2', '3', '4', '5', '6']],
    [[1.5, 7, 7], ['8', '7', '7']],
    [[999999999, 1e9, 1e21, undefined], ['999999999', '1000000000', '1000000001', '1000000002']],
    [[1e300, undefined, NaN], ['1', '2', '3']],
  ] as Array<[Array<number | undefined>, string[]]>) {
    const eintraege = lies(eingetragen.map((channel, i) => lampe(`n${i}`, { channel })));
    assert.deepEqual(eintraege.map((e) => e.id), soll, `Kanaele ${eingetragen.join(', ')}`);
    assert.deepEqual(eintraege.map((e) => e.numerisch), soll, `Kanaele ${eingetragen.join(', ')}: FixtureIDNumeric`);
  }

  // Viele: jede zweite Lampe ohne Kanal, die Kanaele laufen rueckwaerts.
  const viele = Array.from({ length: 3000 }, (_, i) => lampe(`v${i}`, i % 2 ? {} : { channel: 1500 - i / 2 }));
  const nummern = lies(viele);
  assert.equal(new Set(nummern.map((e) => e.numerisch)).size, viele.length, 'eine vergebene Nummer kommt doppelt vor');
  viele.forEach((f, i) => { if (f.channel != null) assert.equal(nummern[i].id, String(f.channel)); });
  assert.ok(nummern.every((e) => /^\d+$/.test(e.numerisch) && e.id === e.numerisch));

  // Berechnet, nicht gewuerfelt: derselbe Plan ergibt dieselben Bytes.
  const kopie = JSON.parse(JSON.stringify(viele)) as PlacedFixture[];
  assert.deepEqual(buildMvr(viele, [], 'Patch', 'p1'), buildMvr(kopie, [], 'Patch', 'p1'), 'derselbe Plan ergab andere Bytes');
  console.log('✓ MVR erfindet nichts: ohne Adresse kein <Addresses>, ohne Kanal eine freie Nummer hinter dem hoechsten Kanal');
}
