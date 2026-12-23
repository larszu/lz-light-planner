// MVR ("My Virtual Rig") export — the GDTF/MVR interchange format created by
// Vectorworks, MA Lighting and Robe so a rig (fixtures, positions, patch) moves
// between tools (Capture, grandMA3, WYSIWYG, Vectorworks, BlenderDMX, …) without
// re-keying. An .mvr is a ZIP holding GeneralSceneDescription.xml.
//
// We export every fixture as an MVR <Fixture> with a world transform, its DMX
// address and channel/unit numbers, referencing a GDTF spec by name. A
// conventional fixture is turned towards its focus point; a moving head keeps
// its base as it hangs and names the focus point (<Focus>). GDTF profile files are not embedded — importers relink the
// fixture type from their own library — so this is a best-effort, widely
// readable transfer of the plot layout and patch, which is the high-value part.
import type { PlacedFixture, Truss } from '../types';
import { UNIVERSE_SIZE, modeOf } from './patch';
import { fixtureUuid, focusUuid, gdtfSpecNames, layerUuid } from './mvrIdentity';
import { SACN_MAX } from './universeIdentity';
import { crc32 } from './zipRead';

// BEDARF 144 — hier stand ein Zufalls-UUID-Erzeuger, und er war der Defekt.
// Jeder Export vergab neue UUIDs, also beschrieb dieselbe Anlage bei jedem Mal
// andere Objekte: wer eine geaenderte `.mvr` nachimportierte, bekam keine
// Aktualisierung, sondern lauter neue Lampen neben den alten. Die Identitaet
// wird jetzt aus der Projekt- und Leuchten-id ABGELEITET und ueberlebt damit
// Speichern, Neuladen und den Export von einem anderen Rechner; siehe
// `mvrIdentity.ts`.

/**
 * Fassung des Exports, im Kopf der Datei als `providerVersion`.
 *
 * 1.0  y des Plans unveraendert: die Szene stand gespiegelt.
 * 1.1  rechtshaendig, wie es die Spezifikation verlangt.
 * 1.2  Moving Heads: die Matrix ist die Lage des Fusses, das Ziel steht in
 *      <Focus>. Bis 1.1 war das ganze Geraet zum Ziel gekippt, und jede
 *      Pan/Tilt-Bewegung ging vom gekippten Fuss aus.
 *
 * Leser unterscheiden die beiden an dieser Nummer (der Shading-Simulator von
 * lz-scopes dreht 1.0 selbst um). Wer die Lage im Raum aendert, zaehlt hoch.
 */
const EXPORT_VERSION = '1.2';

// XML 1.0 kennt keine Steuerzeichen und keine halben Zeichenpaare, auch nicht
// maskiert. Eines davon in einem Lampennamen, und kein Leser oeffnet die Datei.
const NOT_XML = /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;
const xmlEsc = (s: string) => s.replace(NOT_XML, '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]!));

/**
 * Ein Punkt des Plans in der MVR-Szene.
 *
 * MVR ist rechtshaendig, z nach oben, in Millimetern. Der Plan hat x nach
 * rechts und y nach UNTEN; mit der Hoehe nach oben ist das linkshaendig. Mit
 * unveraendertem y waere die Szene ein Spiegelbild: fuer das Publikum sind
 * links und rechts vertauscht. Deshalb −y — hier und nur hier, damit Standort
 * und Zielpunkt nie auseinanderlaufen.
 */
const toScene = (x: number, y: number, height: number) => [x * 1000, -y * 1000, height * 1000];

const row = (v: number[]) => `{${v.map((n) => (Math.round(n * 1e6) / 1e6 || 0)).join(',')}}`;

/**
 * Ein Geraet, das den Kopf bewegt: gedreht wird am Pult, nicht am Haken. Eine
 * fremde Projektdatei kann die Kategorie weglassen; das bricht keinen Export ab.
 */
export const hasMovingHead = ({ fixture }: Pick<PlacedFixture, 'fixture'>): boolean =>
  (fixture.category as string | undefined)?.startsWith('moving-') ?? false;

/**
 * Die Lage des Fusses: gerade haengend, um die Senkrechte gedreht.
 *
 * GDTF zeichnet ein Geraet haengend, Pan um z, Tilt um x, der Strahl geht bei
 * Tilt 0 nach −z. Positiver Tilt schwenkt ihn damit nach +y des Geraets. Im
 * Planer zeigt der Kopf bei Pan 0 in Richtung `bodyRotation` (`dmxLive.ts`),
 * also muss +y des Geraets dorthin zeigen. Die Gehaeusedrehung zaehlt im Plan
 * im Uhrzeigersinn, in der Szene gegen ihn; daher das Minus.
 */
function baseMatrix(f: PlacedFixture): string {
  const h = ((f.bodyRotation || 0) * Math.PI) / 180;
  const y = [Math.cos(h), -Math.sin(h), 0];
  const x = [y[1], -y[0], 0];
  return `${row(x)}${row(y)}${row([0, 0, 1])}${row(toScene(f.x, f.y, f.mountingHeight))}`;
}

// 4×3 MVR matrix, four rows {u}{v}{w}{o}: the fixture's local X/Y/Z axes in the
// scene, then its position. The local −Z (GDTF beam axis) is aimed at the focus
// point so the rig reads with roughly correct focus on import.
function aimMatrix(f: PlacedFixture): string {
  const pos = toScene(f.x, f.y, f.mountingHeight);
  const aim = toScene(f.aimX, f.aimY, 0);
  let dx = aim[0] - pos[0], dy = aim[1] - pos[1], dz = aim[2] - pos[2];
  let len = Math.hypot(dx, dy, dz);
  // Lampe am Boden, die auf sich selbst zielt: keine Richtung, also haengend.
  if (len < 1e-6) { dz = -1; len = 1; }
  dx /= len; dy /= len; dz /= len;          // beam direction
  const z = [-dx, -dy, -dz];                // local +Z opposes the beam
  let up = Math.abs(z[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1];
  // x = up × z
  let x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
  let xl = Math.hypot(...x) || 1; x = x.map((v) => v / xl);
  // y = z × x
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return `${row(x)}${row(y)}${row(z)}${row(pos)}`;
}

// Maps each distinct fixture *type* to a stable, 1-based integer for a single
// export. MVR's <FixtureTypeId> groups instances of the same type; importers
// (grandMA3, Capture, Vectorworks) use it to fold identical fixtures into one
// patch type. We key on the library id (e.g. "etc-s4-26") so two S4s share an
// id while an S4 and a Fresnel differ — instead of the old constant 0, which
// collapsed the whole rig into a single anonymous type.
function makeTypeIdMap(): (f: PlacedFixture) => number {
  const ids = new Map<string, number>();
  return (f) => {
    const key = f.fixture.id || `${f.fixture.manufacturer}@${f.fixture.name}`;
    let id = ids.get(key);
    if (id == null) { id = ids.size + 1; ids.set(key, id); }
    return id;
  };
}

/**
 * `<UnitNumber>` ist in der Spezifikation eine ganze Zahl, der Planer laesst
 * Text zu („F1"). Steht genau eine Zahl im Text, ist sie es; sonst steht 0 da:
 * das Element ist Pflicht, und 0 schreiben das Beispiel der Spezifikation und
 * Vectorworks, wo es keine Nummer gibt. Der Text steht vorn im Namen.
 */
const unitInteger = (label = ''): number => Number(/^\D*(\d{1,9})\D*$/.exec(label)?.[1] ?? 0);

/** Steht in der Datei eine andere Unit-Nummer als im Plan? Der Export-Dialog zaehlt diese Lampen. */
export const unitNumberChanges = ({ unitNumber = '' }: PlacedFixture): boolean =>
  unitNumber.trim() !== '' && String(unitInteger(unitNumber)) !== unitNumber.trim();

/**
 * Die absolute DMX-Adresse einer Lampe, oder `undefined`: nicht gepatcht.
 *
 * Eine halbe Angabe oder eine, die es nicht gibt (Adresse 600, Universe 70000),
 * ist keine Adresse. Verrechnet laege sie auf der einer anderen Lampe. Ob das
 * Geraet einen Fussabdruck hat, spielt keine Rolle: am Dimmer ist es die Adresse
 * des Dimmers, und bei mehreren Modi fehlt nur die Wahl.
 *
 * Universe 0 gibt es in Art-Net, in MVR nicht („starting with 1"). Es wird nicht
 * auf 1 verschoben: dann hiesse dasselbe Universe in der MVR anders als auf dem
 * Patch-Blatt und in der Pult-Datei. Der Export-Dialog nennt diese Lampen.
 */
export const mvrAddress = ({ universe: u, dmxAddress: a }: PlacedFixture): number | undefined =>
  Number.isInteger(u) && Number.isInteger(a) && u! >= 1 && u! <= SACN_MAX && a! >= 1 && a! <= UNIVERSE_SIZE
    ? (u! - 1) * UNIVERSE_SIZE + a!
    : undefined;

/**
 * Der Kanal, wenn er in `<FixtureIDNumeric>` passt: eine ganze Zahl ab 0. Aus
 * 1.5 wuerde dort eine 1, und die gehoert schon der Lampe auf Kanal 1. Die
 * Grenze nach oben haelt dahinter Nummern frei und „1e+21" aus der Datei.
 */
export const mvrChannel = ({ channel: c }: PlacedFixture): number | undefined =>
  Number.isInteger(c) && c! >= 0 && c! < 1e9 ? c : undefined;

/**
 * Die Fixture-ID jeder Lampe: ihr Kanal, so wie er im Plan steht, auch doppelt.
 *
 * Das Feld ist Pflicht und soll eindeutig sein. Lampen ohne (brauchbaren) Kanal
 * zaehlen deshalb hinter dem hoechsten Kanal weiter. Dort liegt kein Kanal des
 * Plans, und am Pult rutscht keine davon in eine Auswahl „1 bis 40".
 */
export function mvrFixtureIds(fixtures: readonly PlacedFixture[]): number[] {
  const channels = fixtures.map(mvrChannel);
  let last = channels.reduce<number>((max, c = 0) => Math.max(max, c), 0);
  return channels.map((c) => c ?? (last += 1));
}

/** Number of fixtures sharing a valid channel (not the number of shared channels).
 * The MVR export intentionally preserves those channels as duplicate fixture IDs.
 */
export function mvrDuplicateChannelCount(fixtures: readonly PlacedFixture[]): number {
  const counts = new Map<number, number>();
  for (const fixture of fixtures) {
    const channel = mvrChannel(fixture);
    if (channel !== undefined) counts.set(channel, (counts.get(channel) ?? 0) + 1);
  }
  return [...counts.values()].reduce((total, count) => total + (count > 1 ? count : 0), 0);
}

function fixtureXml(
  f: PlacedFixture,
  fid: number,
  typeId: number,
  projectId: string,
  spec: string,
): string {
  const name = xmlEsc(f.unitNumber ? `${f.unitNumber} ${f.fixture.name}` : f.fixture.name);
  // Der Modusname muss einem DMXMode der GDTF-Datei entsprechen. Bekannt ist
  // er nur, wenn der Modus aus einer GDTF-Datei kam.
  const mode = modeOf(f);
  const modeName = mode?.origin === 'gdtf' ? mode.name : 'Default';
  // Ohne Adresse fehlt das ganze Element („0 or 1" in Tabelle 26). Eine 0 oder
  // ein leeres <Address> lesen manche Programme (pymvr) als Adresse 1.
  const addr = mvrAddress(f);
  const purpose = f.purpose?.trim();
  const moving = hasMovingHead(f);
  const focus = focusUuid(projectId, f.id);
  return [
    `      <Fixture name="${name}" uuid="${fixtureUuid(projectId, f.id)}">`,
    `        <Matrix>${moving ? baseMatrix(f) : aimMatrix(f)}</Matrix>`,
    `        <GDTFSpec>${xmlEsc(spec)}</GDTFSpec>`,
    `        <GDTFMode>${xmlEsc(modeName)}</GDTFMode>`,
    ...(moving ? [`        <Focus>${focus}</Focus>`] : []),
    ...(purpose ? [`        <Function>${xmlEsc(purpose)}</Function>`] : []),
    ...(addr != null ? [`        <Addresses><Address break="0">${addr}</Address></Addresses>`] : []),
    `        <FixtureID>${fid}</FixtureID>`,
    `        <FixtureIDNumeric>${fid}</FixtureIDNumeric>`,
    `        <UnitNumber>${unitInteger(f.unitNumber)}</UnitNumber>`,
    `        <FixtureTypeId>${typeId}</FixtureTypeId>`,
    `        <CustomId>0</CustomId>`,
    `        <CastShadow>true</CastShadow>`,
    `      </Fixture>`,
    // Der Zielpunkt am Boden. <Geometries> ist Pflicht (Tabelle 24), auch leer.
    ...(moving ? [
      `      <FocusPoint name="${name}" uuid="${focus}">`,
      `        <Matrix>${row([1, 0, 0])}${row([0, 1, 0])}${row([0, 0, 1])}${row(toScene(f.aimX, f.aimY, 0))}</Matrix>`,
      '        <Geometries/>',
      '      </FocusPoint>',
    ] : []),
  ].join('\n');
}

/**
 * ADR-005, Regel 3 — was hier NICHT hineingeht, steht hier.
 *
 * Der Parameter heisst `_trusses`, weil er entgegengenommen und nicht benutzt
 * wird: die Szene enthaelt ausschliesslich Fixtures. Traversen im MVR
 * abzubilden hiesse, ihre Geometrie und einen GDTF-Bezug zu erzeugen — eine
 * Erweiterung, keine Reparatur, und sie gehoert entschieden.
 *
 * Solange sie fehlt, darf der Export das nicht verschweigen: die Oberflaeche
 * bewirbt „Rig mit Positionen & Patch", und die Traverse IST das Rig. Der
 * Export-Dialog nennt die Zahl der nicht enthaltenen Traversen; siehe
 * ScheduleDialog.
 *
 * MVR ist ein reiner Ausgabeweg — es gibt keinen Importer, lights eigene
 * Traversen bleiben also in der Projektdatei. Das ist eine Grenze, kein
 * Verlust. Eine Grenze berechtigt aber nicht zum Schweigen.
 */
export function buildSceneDescription(
  fixtures: PlacedFixture[],
  _trusses: Truss[],
  projectName: string,
  /**
   * BEDARF 144 — der Namensraum der Identitaeten. Zwei Projekte mit derselben
   * Leuchten-id bekaemen sonst dieselbe UUID, und wer beide in einen
   * Visualisierer laedt, sieht eine Leuchte statt zweier. Vorbelegt, damit
   * bestehende Aufrufer nicht brechen; der Dialog reicht die echte
   * Projekt-Kennung durch.
   */
  projectId = 'lightplanner',
): string {
  const ebene = layerUuid(projectId, projectName || 'Lichtplan');
  const typeIdFor = makeTypeIdMap();
  // Ein Dateiname je Typ, kollisionsfrei und in der Reihenfolge des ersten
  // Auftretens vergeben: „Source/Four" und „Source:Four" fielen vorher beide
  // auf `ETC_Source_Four.gdtf`, und der Importer bekam fuer zwei Geraete
  // denselben Bezug.
  const specs = gdtfSpecNames(fixtures.map((f) => f.fixture));
  const specOf = (f: PlacedFixture): string =>
    specs.byType.get(`${f.fixture.manufacturer}@${f.fixture.name}`) ?? 'Fixture.gdtf';
  const ids = mvrFixtureIds(fixtures);
  const body = fixtures.map((f, i) => fixtureXml(f, ids[i], typeIdFor(f), projectId, specOf(f))).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<GeneralSceneDescription verMajor="1" verMinor="6" provider="LightPlanner" providerVersion="${EXPORT_VERSION}">`,
    '  <Scene>',
    '    <AUXData/>',
    '    <Layers>',
    `      <Layer name="${xmlEsc(projectName || 'Lichtplan')}" uuid="${ebene}">`,
    '        <ChildList>',
    body,
    '        </ChildList>',
    '      </Layer>',
    '    </Layers>',
    '  </Scene>',
    '</GeneralSceneDescription>',
    '',
  ].join('\n');
}

// ── Minimal ZIP writer (STORE / no compression) ──────────────────────────────
interface ZipEntry { name: string; data: Uint8Array }

/**
 * BEDARF 144 — der Zeitstempel im Archiv ist FEST.
 *
 * 1980-01-01 ist der kleinste Wert, den das DOS-Datumsfeld darstellen kann,
 * und die uebliche Wahl fuer reproduzierbare ZIPs. Mit der Uhr darin ergaebe
 * derselbe Plan zweimal verschiedene Bytes — und damit liesse sich nicht mehr
 * pruefen, ob zwei Exporte dieselbe Anlage beschreiben. Gelesen wird das Feld
 * von keinem MVR-Programm; wann eine Datei entstanden ist, sagt das
 * Dateisystem.
 */
const DOS_EPOCH_TIME = 0;
const DOS_EPOCH_DATE = (1 << 5) | 1; // Jahr 1980, Monat 1, Tag 1

export function zipStore(entries: ZipEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const dosTime = DOS_EPOCH_TIME;
  const dosDate = DOS_EPOCH_DATE;

  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const crc = crc32(e.data);
    const size = e.data.length;
    // Umlaute im Namen: ohne dieses Bit lesen Entpacker ihn in einem alten Zeichensatz.
    const flags = nameBytes.length === e.name.length ? 0 : 0x0800;

    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);            // version needed
    lh.setUint16(6, flags, true);
    lh.setUint16(8, 0, true);             // method = store
    lh.setUint16(10, dosTime, true);
    lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true);         // compressed
    lh.setUint32(22, size, true);         // uncompressed
    lh.setUint16(26, nameBytes.length, true);
    lh.setUint16(28, 0, true);            // extra len
    const localHeader = new Uint8Array(lh.buffer);
    locals.push(localHeader, nameBytes, e.data);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);            // version made by
    ch.setUint16(6, 20, true);            // version needed
    ch.setUint16(8, flags, true);
    ch.setUint16(10, 0, true);            // method
    ch.setUint16(12, dosTime, true);
    ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true);
    ch.setUint32(24, size, true);
    ch.setUint16(28, nameBytes.length, true);
    ch.setUint16(30, 0, true);            // extra
    ch.setUint16(32, 0, true);            // comment
    ch.setUint16(34, 0, true);            // disk start
    ch.setUint16(36, 0, true);            // internal attrs
    ch.setUint32(38, 0, true);            // external attrs
    ch.setUint32(42, offset, true);       // local header offset
    centrals.push(new Uint8Array(ch.buffer), nameBytes);

    offset += localHeader.length + nameBytes.length + size;
  }

  const cdSize = centrals.reduce((s, c) => s + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(4, 0, true);
  eocd.setUint16(6, 0, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, offset, true);       // CD offset
  eocd.setUint16(20, 0, true);

  const chunks = [...locals, ...centrals, new Uint8Array(eocd.buffer)];
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

/**
 * Ein vollstaendiges `.mvr`-Archiv.
 *
 * REPRODUZIERBAR (Bedarf 144): derselbe Plan ergibt dieselben Bytes. Das ist
 * keine Kosmetik — nur so laesst sich sagen, ob zwei Dateien dieselbe Anlage
 * beschreiben, und nur so bleibt ein Nachimport ein Abgleich statt einer
 * Verdopplung.
 */
export function buildMvr(
  fixtures: PlacedFixture[],
  trusses: Truss[],
  projectName: string,
  projectId = 'lightplanner',
): Uint8Array {
  const xml = buildSceneDescription(fixtures, trusses, projectName, projectId);
  return zipStore([{ name: 'GeneralSceneDescription.xml', data: new TextEncoder().encode(xml) }]);
}
