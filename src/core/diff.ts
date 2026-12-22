// Project version diff — "what changed since the last version?". Compares two
// project documents item-by-item (by id) and reports added / removed / changed
// fixtures, persons, trusses, walls, stage elements and ceilings, with the
// concrete field changes per item. Pure data in, a structured diff out.
import type {
  ProjectData, PlacedFixture, Person, Truss, Wall, StageElement, Ceiling,
  Shape, Fixture, FixtureGroup, Scene, CameraView, Layers, LayerKey,
  FloorMaterial, SunSettings,
} from '../types';
import { gelLibrary } from './gelLibrary';
import { format, sourceText, type Translate } from './text';

export interface FieldChange { field: string; from: string; to: string }
export interface ItemChange { id: string; label: string; fields: FieldChange[] }
export interface CategoryDiff {
  added: { id: string; label: string }[];
  removed: { id: string; label: string }[];
  changed: ItemChange[];
}
export interface ProjectDiff {
  fixtures: CategoryDiff;
  persons: CategoryDiff;
  trusses: CategoryDiff;
  walls: CategoryDiff;
  stageElements: CategoryDiff;
  ceilings: CategoryDiff;
  // ── B-21, zweite Haelfte: die uebrigen acht Kategorien ──────────────────
  shapes: CategoryDiff;
  customFixtures: CategoryDiff;
  fixtureGroups: CategoryDiff;
  scenes: CategoryDiff;
  cameras: CategoryDiff;
  /** `layers`, `floor` und `sun` sind KEINE Listen — je ein Einzelstueck. */
  layers: CategoryDiff;
  floor: CategoryDiff;
  sun: CategoryDiff;
  total: number;
  /**
   * Kategorien, die sich UNTERSCHEIDEN, aber nicht aufgeschluesselt werden —
   * beim Namen genannt (B-21).
   *
   * `diffProjects` vergleicht sechs von vierzehn inhaltlichen Kategorien
   * Feld fuer Feld. Fuer die uebrigen acht fehlt, was ein solcher Vergleich
   * braucht: eine Beschriftungsfunktion und eine Feldliste — welche Felder
   * eine Aenderung AUSMACHEN und wie sie heissen, ist eine
   * Produktentscheidung, und `layers`, `floor` und `sun` sind ueberdies keine
   * Listen, auf die `diffList` passt.
   *
   * Was daraus NICHT folgt: dass die Oberflaeche „Keine Unterschiede zum
   * aktuellen Stand" sagen darf, wenn sich eine dieser acht geaendert hat.
   * Das ist keine Luecke in der Anzeige, sondern eine Falschaussage — der
   * Nutzer verwirft daraufhin eine Version, die sich sehr wohl unterscheidet.
   *
   * Ob sich etwas geaendert hat, laesst sich ohne jede Produktentscheidung
   * feststellen: ein Vergleich der Werte. Nur das WAS bleibt offen. Also
   * sagen wir genau das — „Szenen unterscheiden sich" — statt zu schweigen.
   */
  unnamed: string[];
}

// A field to watch: how to read it (as a display string) and its German label.
interface FieldSpec<T> { label: string; get: (t: T) => string }

const num = (n: number | undefined, unit = '') => (n == null ? '–' : `${Math.round(n * 100) / 100}${unit}`);
const gelNames = (ids?: string[]) =>
  (ids ?? []).map((id) => gelLibrary.find((g) => g.id === id)?.code ?? id).join('+') || '–';

function diffList<T extends { id: string }>(
  before: T[], after: T[], label: (t: T) => string, specs: FieldSpec<T>[],
): CategoryDiff {
  const a = new Map(before.map((t) => [t.id, t]));
  const b = new Map(after.map((t) => [t.id, t]));
  const added = after.filter((t) => !a.has(t.id)).map((t) => ({ id: t.id, label: label(t) }));
  const removed = before.filter((t) => !b.has(t.id)).map((t) => ({ id: t.id, label: label(t) }));
  const changed: ItemChange[] = [];
  for (const [id, prev] of a) {
    const next = b.get(id);
    if (!next) continue;
    const fields: FieldChange[] = [];
    for (const s of specs) {
      const from = s.get(prev), to = s.get(next);
      if (from !== to) fields.push({ field: s.label, from, to });
    }
    if (fields.length) changed.push({ id, label: label(next), fields });
  }
  return { added, removed, changed };
}

const fixtureLabel = (f: PlacedFixture) =>
  (f.unitNumber ? `#${f.unitNumber} ` : f.channel != null ? `Ch ${f.channel} ` : '') + f.fixture.name;

const FIXTURE_FIELDS = (t: Translate): FieldSpec<PlacedFixture>[] => [
  { label: t('diff.f.position', 'Position'), get: (f) => `${num(f.x)},${num(f.y)}` },
  { label: t('diff.f.height', 'Height'), get: (f) => num(f.mountingHeight, ' m') },
  { label: t('diff.f.target', 'Aim'), get: (f) => `${num(f.aimX)},${num(f.aimY)}` },
  { label: t('diff.f.dimmer', 'Dimmer'), get: (f) => num(f.dimming, ' %') },
  { label: t('diff.f.channel', 'Channel'), get: (f) => (f.channel == null ? '–' : String(f.channel)) },
  { label: 'DMX', get: (f) => (f.universe != null && f.dmxAddress != null ? `${f.universe}.${f.dmxAddress}` : '–') },
  { label: t('diff.f.colorTemp', 'Colour temp.'), get: (f) => num(f.currentColorTemp, ' K') },
  { label: t('diff.f.gel', 'Gel'), get: (f) => gelNames(f.gelFilterIds) },
  { label: t('diff.f.purpose', 'Purpose'), get: (f) => f.purpose || '–' },
  { label: t('diff.f.muted', 'Muted'), get: (f) => (f.hidden ? t('doc.yes', 'yes') : t('doc.no', 'no')) },
  { label: t('diff.f.focused', 'Focused'), get: (f) => (f.focused ? t('doc.yes', 'yes') : t('doc.no', 'no')) },
  { label: t('diff.f.focusNote', 'Focus note'), get: (f) => f.focusNote || '–' },
];

const personLabel = (t: Translate) => (p: Person) => p.label || `${t('diff.c.person', 'Person')} ${num(p.height, ' m')}`;
const PERSON_FIELDS = (t: Translate): FieldSpec<Person>[] => [
  { label: t('diff.f.position', 'Position'), get: (p) => `${num(p.x)},${num(p.y)}` },
  { label: t('diff.f.size', 'Size'), get: (p) => num(p.height, ' m') },
  { label: t('diff.f.pose', 'Pose'), get: (p) => p.posture ?? p.pose ?? 'standing' },
  { label: t('diff.f.facing', 'Facing'), get: (p) => num(p.facing, '°') },
  { label: t('diff.f.look', 'Look'), get: (p) => (p.look ? JSON.stringify(p.look) : '–') },
];

const trussLabel = (t: Translate) => (tr: Truss) => tr.label || t('diff.c.truss', 'Truss');
const TRUSS_FIELDS = (t: Translate): FieldSpec<Truss>[] => [
  { label: t('diff.f.start', 'Start'), get: (tr) => `${num(tr.x1)},${num(tr.y1)}` },
  { label: t('diff.f.end', 'End'), get: (tr) => `${num(tr.x2)},${num(tr.y2)}` },
  { label: t('diff.f.height', 'Height'), get: (tr) => num(tr.height, ' m') },
  { label: t('diff.f.capacity', 'Load limit'), get: (tr) => num(tr.capacity, ' kg') },
];

const wallLabel = (t: Translate) => (w: Wall) => w.label || t('diff.c.wall', 'Wall');
const WALL_FIELDS = (t: Translate): FieldSpec<Wall>[] => [
  { label: t('diff.f.height', 'Height'), get: (w) => num(w.height, ' m') },
  { label: t('diff.f.reflectance', 'Reflectance'), get: (w) => num(w.reflectance) },
  { label: t('diff.f.colour', 'Colour'), get: (w) => w.color },
  { label: t('diff.f.surface', 'Surface'), get: (w) => w.material || 'plaster' },
];

const stageLabel = (t: Translate) => (s: StageElement) => s.label || t('diff.c.stageElement', 'Stage');
const STAGE_FIELDS = (t: Translate): FieldSpec<StageElement>[] => [
  { label: t('diff.f.position', 'Position'), get: (s) => `${num(s.x)},${num(s.y)}` },
  { label: t('diff.f.size', 'Size'), get: (s) => `${num(s.width)}×${num(s.depth)} m` },
  { label: t('diff.f.height', 'Height'), get: (s) => num(s.height, ' m') },
];

const ceilingLabel = (t: Translate) => (c: Ceiling) => c.label || t('diff.c.ceiling', 'Ceiling');
const CEILING_FIELDS = (t: Translate): FieldSpec<Ceiling>[] => [
  { label: t('diff.f.height', 'Height'), get: (c) => num(c.height, ' m') },
  { label: t('diff.f.reflectance', 'Reflectance'), get: (c) => num(c.reflectance) },
];

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(val as Record<string, unknown>).sort()) {
        out[k] = (val as Record<string, unknown>)[k];
      }
      return out;
    }
    return val;
  }) ?? 'undefined';

// ───────────────────────────────────────────────────────────────────────────
// B-21, zweite Haelfte: die uebrigen acht Kategorien, Feld fuer Feld.
//
// Der Eintrag nannte als Grund fuer das Warten zwei Dinge: eine
// Beschriftungsfunktion und eine Feldliste je Kategorie („welche Felder eine
// Aenderung AUSMACHEN und wie sie benannt werden"), und dass `layers`, `floor`
// und `sun` keine Listen sind, auf die `diffList` passt.
//
// Beides ist hier beantwortet, und zwar nach EINER Regel, damit es keine
// Geschmacksfrage bleibt: aufgezaehlt wird, was der Nutzer im Dialog SETZEN
// kann, mit dem Namen, den die Oberflaeche dafuer benutzt. Kein Feld wird
// weggelassen, weil es „unwichtig" waere — genau dieses Weglassen ist der
// Defekt, gegen den B-21 angetreten ist.
//
// Fuer die drei Einzelstuecke gibt es `diffSingle`: dieselbe `CategoryDiff`-
// Form, aber mit genau einer moeglichen Zeile. Ein Einzelstueck kann
// hinzukommen (vorher nicht gesetzt), wegfallen (jetzt nicht mehr gesetzt)
// oder sich aendern — dieselben drei Faelle wie bei einer Liste, nur ohne Id.
// ───────────────────────────────────────────────────────────────────────────

/**
 * Ein Einzelstueck (kein Listenelement) vergleichen.
 *
 * `id` ist der feste Schluessel des Stuecks — es gibt nur eines davon, und
 * der Dialog braucht trotzdem etwas, woran er die Zeile haengt.
 */
function diffSingle<T>(
  before: T | undefined, after: T | undefined,
  id: string, label: string, specs: FieldSpec<T>[],
): CategoryDiff {
  if (before === undefined && after === undefined) return { added: [], removed: [], changed: [] };
  if (before === undefined) return { added: [{ id, label }], removed: [], changed: [] };
  if (after === undefined) return { added: [], removed: [{ id, label }], changed: [] };
  const fields: FieldChange[] = [];
  for (const s of specs) {
    const from = s.get(before), to = s.get(after);
    if (from !== to) fields.push({ field: s.label, from, to });
  }
  return { added: [], removed: [], changed: fields.length ? [{ id, label, fields }] : [] };
}

const punkte = (ps?: { x: number; y: number }[]) =>
  (ps ?? []).map((p) => `${num(p.x)},${num(p.y)}`).join(' ') || '–';

const shapeLabel = (t: Translate) => (s: Shape) => s.label || (s.type === 'measure' ? t('diff.measure', 'Dimension') : s.type === 'line' ? t('diff.line', 'Line') : t('diff.rect', 'Rectangle'));
const SHAPE_FIELDS = (t: Translate): FieldSpec<Shape>[] => [
  { label: t('diff.f.kind', 'Kind'), get: (s) => s.type },
  { label: t('diff.f.points', 'Points'), get: (s) => punkte(s.points) },
  { label: t('diff.f.colour', 'Colour'), get: (s) => s.color },
];

const customFixtureLabel = (f: Fixture) => `${f.manufacturer} ${f.name}`.trim() || f.id;
const CUSTOM_FIXTURE_FIELDS = (t: Translate): FieldSpec<Fixture>[] => [
  { label: t('diff.f.category', 'Category'), get: (f) => f.category },
  { label: t('diff.f.wattage', 'Wattage'), get: (f) => num(f.wattage, ' W') },
  { label: t('diff.f.lumens', 'Luminous flux'), get: (f) => num(f.lumens, ' lm') },
  { label: 'Beam', get: (f) => num(f.beamAngle, '°') },
  { label: 'Field', get: (f) => num(f.fieldAngle, '°') },
  { label: 'Zoom', get: (f) => (f.zoomRange ? `${num(f.zoomRange[0], '°')}–${num(f.zoomRange[1], '°')}` : '–') },
  { label: t('diff.f.colorTemp', 'Colour temp.'), get: (f) => num(f.colorTemp, ' K') },
  { label: t('diff.f.weight', 'Weight'), get: (f) => num(f.weight, ' kg') },
  { label: t('diff.f.mount', 'Mounting'), get: (f) => f.mountType },
  { label: t('diff.f.dmxChannels', 'DMX channels'), get: (f) => (f.dmxChannels == null ? '–' : String(f.dmxChannels)) },
  { label: t('diff.f.powerConnector', 'Power connector'), get: (f) => f.powerConnector || '–' },
];

const groupLabel = (t: Translate) => (g: FixtureGroup) => g.label || t('diff.c.group', 'Group');
const GROUP_FIELDS = (t: Translate): FieldSpec<FixtureGroup>[] => [
  // Sortiert verglichen: die REIHENFOLGE in einer Gruppe bedeutet nichts, und
  // eine Umsortierung als Aenderung zu melden waere ein falscher Alarm.
  { label: t('diff.f.fixtures', 'Fixtures'), get: (g) => [...(g.fixtureIds ?? [])].sort().join(', ') || '–' },
  { label: t('diff.f.count', 'Count'), get: (g) => String((g.fixtureIds ?? []).length) },
];

const sceneLabel = (t: Translate) => (s: Scene) => s.name || t('diff.c.scene', 'Scene');
const SCENE_FIELDS = (t: Translate): FieldSpec<Scene>[] => [
  { label: t('diff.f.parent', 'Parent'), get: (s) => s.parentId || '–' },
  // Die Zustaende sind eine Abbildung Leuchte -> Werte. Verglichen wird ihr
  // Inhalt, nicht ihre Schluesselreihenfolge (siehe `stable`), und gemeldet
  // wird, WIE VIELE Leuchten die Szene stellt und welche sich geaendert haben.
  { label: t('diff.f.setFixtures', 'Fixtures set'), get: (s) => String(Object.keys(s.states ?? {}).length) },
  { label: t('diff.f.values', 'Values'), get: (s) => stable(s.states) },
];

const cameraLabel = (t: Translate) => (c: CameraView) => c.label || t('diff.c.camera', 'Camera');
const CAMERA_FIELDS = (t: Translate): FieldSpec<CameraView>[] => [
  { label: t('diff.f.position', 'Position'), get: (c) => `${num(c.x)},${num(c.y)}` },
  { label: t('diff.f.eyeHeight', 'Eye height'), get: (c) => num(c.height, ' m') },
  { label: t('diff.f.target', 'Aim'), get: (c) => `${num(c.aimX)},${num(c.aimY)}` },
  { label: t('diff.f.fov', 'Field of view'), get: (c) => num(c.fov, '°') },
];

/** Die Ebenen-Schluessel in fester Reihenfolge — sonst wackelt die Meldung. */
const LAYER_KEYS: LayerKey[] = [
  'fixtures', 'persons', 'trusses', 'stage', 'shapes', 'ceilings', 'walls', 'floorPlan',
];
const layerLabel = (k: LayerKey, t: Translate): string => {
  switch (k) {
    case 'fixtures': return t('diff.c.fixtures', 'Fixtures');
    case 'persons': return t('diff.c.persons', 'People');
    case 'trusses': return t('diff.c.trusses', 'Trusses');
    case 'stage': return t('diff.c.stageElement', 'Stage');
    case 'shapes': return t('diff.c.shapes', 'Shapes');
    case 'ceilings': return t('diff.c.ceilings', 'Ceilings');
    case 'walls': return t('diff.c.walls', 'Walls');
    case 'floorPlan': return t('diff.c.floorPlan', 'Floor plan');
  }
};
const LAYER_FIELDS = (t: Translate): FieldSpec<Layers>[] => LAYER_KEYS.map((k) => ({
  label: layerLabel(k, t),
  get: (l: Layers) => {
    const info = l?.[k];
    if (!info) return '–';
    return `${info.visible ? t('diff.visible', 'visible') : t('diff.hidden', 'hidden')}, ${info.locked ? t('diff.locked', 'locked') : t('diff.unlocked', 'unlocked')}`;
  },
}));

const FLOOR_FIELDS = (t: Translate): FieldSpec<FloorMaterial>[] => [
  { label: t('diff.f.preset', 'Preset'), get: (f) => f.preset },
  { label: t('diff.f.colour', 'Colour'), get: (f) => f.color },
];

const SUN_FIELDS = (t: Translate): FieldSpec<SunSettings>[] => [
  { label: t('diff.f.active', 'Active'), get: (s) => (s.enabled ? t('doc.yes', 'yes') : t('doc.no', 'no')) },
  { label: t('diff.f.place', 'Location'), get: (s) => `${num(s.latitude, '°')} / ${num(s.longitude, '°')}` },
  { label: t('diff.f.date', 'Date'), get: (s) => s.date || '–' },
  { label: t('diff.f.time', 'Time'), get: (s) => s.time || '–' },
  { label: t('diff.f.north', 'North direction'), get: (s) => num(s.northDeg, '°') },
  { label: t('diff.f.weather', 'Weather'), get: (s) => s.weather ?? t('diff.clear', 'clear') },
];

const count = (d: CategoryDiff) => d.added.length + d.removed.length + d.changed.length;

/**
 * Kategorien, die sich unterscheiden, aber nicht aufgeschluesselt sind.
 *
 * B-21, zweite Haelfte (2026-09-08): Es gibt keine mehr — alle vierzehn
 * inhaltlichen Kategorien werden Feld fuer Feld verglichen. Die Funktion
 * bleibt, weil `ProjectDiff.unnamed` das Versprechen der Oberflaeche traegt
 * („Keine Unterschiede" nur, wenn WIRKLICH keine da sind), und weil eine
 * fuenfzehnte Kategorie sonst wieder still durchfallen wuerde.
 *
 * Sie vergleicht deshalb den GANZEN Datensatz gegen die Summe dessen, was
 * `diffProjects` abdeckt: was uebrigbleibt, wird beim Namen genannt. Neu
 * hinzukommende Felder in `ProjectData` fallen damit von selbst auf, statt
 * auf eine Liste zu warten, die jemand nachzieht.
 */
const VERGLICHENE_SCHLUESSEL: readonly (keyof ProjectData)[] = [
  'fixtures', 'persons', 'trusses', 'walls', 'stageElements', 'ceilings',
  'shapes', 'customFixtures', 'fixtureGroups', 'scenes', 'cameras',
  'layers', 'floor', 'sun',
];

/**
 * Schluessel, die KEINE inhaltliche Kategorie sind und deshalb nicht als
 * Unterschied gelten. Jeder mit Begruendung — eine stille Ausnahme waere
 * genau das Loch, das B-21 beschrieben hat.
 */
const KEINE_KATEGORIE: readonly (keyof ProjectData)[] = [
  // Der Kopf des Projekts: Name, Autor, Zeitstempel. `updatedAt` aendert sich
  // bei JEDEM Speichern — als Unterschied gemeldet waere jede Version
  // "geaendert", und die Aussage waere wertlos.
  'meta',
  // Wie Universe-Zahlen zu lesen sind und welche Phasen der Anschluss fuehrt:
  // Angaben ueber den Plan, keine Gegenstaende in ihm. Sie erscheinen in
  // eigenen Dialogen mit eigener Anzeige.
  'dmxProtocol', 'phaseTemplate',
  // Der Grundriss ist ein Bild; ein Feld-Vergleich waere ein Byte-Vergleich.
  'floorPlan',
];

export function unnamedDifferences(before: ProjectData, after: ProjectData): string[] {
  const alle = new Set<string>([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const offen: string[] = [];
  for (const key of alle) {
    if ((VERGLICHENE_SCHLUESSEL as readonly string[]).includes(key)) continue;
    if ((KEINE_KATEGORIE as readonly string[]).includes(key)) continue;
    const a = (before as unknown as Record<string, unknown>)?.[key];
    const b = (after as unknown as Record<string, unknown>)?.[key];
    if (stable(a) !== stable(b)) offen.push(key);
  }
  return offen.sort();
}

export function diffProjects(
  before: ProjectData,
  after: ProjectData,
  t: Translate = sourceText,
): ProjectDiff {
  const d: Omit<ProjectDiff, 'total' | 'unnamed'> = {
    fixtures: diffList(before.fixtures ?? [], after.fixtures ?? [], fixtureLabel, FIXTURE_FIELDS(t)),
    persons: diffList(before.persons ?? [], after.persons ?? [], personLabel(t), PERSON_FIELDS(t)),
    trusses: diffList(before.trusses ?? [], after.trusses ?? [], trussLabel(t), TRUSS_FIELDS(t)),
    walls: diffList(before.walls ?? [], after.walls ?? [], wallLabel(t), WALL_FIELDS(t)),
    stageElements: diffList(before.stageElements ?? [], after.stageElements ?? [], stageLabel(t), STAGE_FIELDS(t)),
    ceilings: diffList(before.ceilings ?? [], after.ceilings ?? [], ceilingLabel(t), CEILING_FIELDS(t)),
    shapes: diffList(before.shapes ?? [], after.shapes ?? [], shapeLabel(t), SHAPE_FIELDS(t)),
    customFixtures: diffList(before.customFixtures ?? [], after.customFixtures ?? [], customFixtureLabel, CUSTOM_FIXTURE_FIELDS(t)),
    fixtureGroups: diffList(before.fixtureGroups ?? [], after.fixtureGroups ?? [], groupLabel(t), GROUP_FIELDS(t)),
    scenes: diffList(before.scenes ?? [], after.scenes ?? [], sceneLabel(t), SCENE_FIELDS(t)),
    cameras: diffList(before.cameras ?? [], after.cameras ?? [], cameraLabel(t), CAMERA_FIELDS(t)),
    layers: diffSingle(before.layers, after.layers, 'layers', t('diff.c.layers', 'Layers'), LAYER_FIELDS(t)),
    floor: diffSingle(before.floor, after.floor, 'floor', t('diff.c.floor', 'Floor'), FLOOR_FIELDS(t)),
    sun: diffSingle(before.sun, after.sun, 'sun', t('diff.c.sun', 'Sun'), SUN_FIELDS(t)),
  };
  const total = ALLE_KATEGORIEN.reduce((n, k) => n + count(d[k]), 0);
  return { ...d, total, unnamed: unnamedDifferences(before, after) };
}

/**
 * Die Kategorien des Vergleichs, in Anzeigereihenfolge — als DATEN.
 *
 * B-21 (2026-09-08): `total` wurde vorher als Summe von sechs handgeschriebenen
 * `count(...)`-Aufrufen gebildet. Eine siebte Kategorie haette man dort
 * vergessen koennen, und dann waere `total` wieder kleiner als die Wahrheit —
 * derselbe Defekt eine Ebene tiefer. Jetzt zaehlt die Liste, und der Test
 * haelt fest, dass sie vollstaendig ist.
 */
export const ALLE_KATEGORIEN = [
  'fixtures', 'persons', 'trusses', 'walls', 'stageElements', 'ceilings',
  'shapes', 'customFixtures', 'fixtureGroups', 'scenes', 'cameras',
  'layers', 'floor', 'sun',
] as const satisfies readonly (keyof Omit<ProjectDiff, 'total' | 'unnamed'>)[];

/** Anzeigename je Kategorie — Einzahl und Mehrzahl, fuer Dialog und Zeitachse. */
export const kategorieNamen = (
  key: (typeof ALLE_KATEGORIEN)[number],
  t: Translate = sourceText,
): [string, string] => {
  switch (key) {
    case 'fixtures': return [t('diff.c.fixture', 'Fixture'), t('diff.c.fixtures', 'Fixtures')];
    case 'persons': return [t('diff.c.person', 'Person'), t('diff.c.persons', 'People')];
    case 'trusses': return [t('diff.c.truss', 'Truss'), t('diff.c.trusses', 'Trusses')];
    case 'walls': return [t('diff.c.wall', 'Wall'), t('diff.c.walls', 'Walls')];
    case 'stageElements': return [t('diff.c.stageElement', 'Stage'), t('diff.c.stageElements', 'Stages')];
    case 'ceilings': return [t('diff.c.ceiling', 'Ceiling'), t('diff.c.ceilings', 'Ceilings')];
    case 'shapes': return [t('diff.c.shape', 'Shape'), t('diff.c.shapes', 'Shapes')];
    case 'customFixtures':
      return [t('diff.c.customFixture', 'Custom fixture'), t('diff.c.customFixtures', 'Custom fixtures')];
    case 'fixtureGroups': return [t('diff.c.group', 'Group'), t('diff.c.groups', 'Groups')];
    case 'scenes': return [t('diff.c.scene', 'Scene'), t('diff.c.scenes', 'Scenes')];
    case 'cameras': return [t('diff.c.camera', 'Camera'), t('diff.c.cameras', 'Cameras')];
    case 'layers': return [t('diff.c.layers', 'Layers'), t('diff.c.layers', 'Layers')];
    case 'floor': return [t('diff.c.floor', 'Floor'), t('diff.c.floor', 'Floor')];
    case 'sun': return [t('diff.c.sun', 'Sun'), t('diff.c.sun', 'Sun')];
  }
};

export const categoryCount = count;

// A short human label for the change between two states (for the undo timeline
// and the activity log). e.g. "+1 Leuchte", "Leuchte verschoben, +1 Wand".
// `null`, wenn sich nichts Erkennbares geaendert hat: frueher stand dafuer das
// Wort „Geaendert" als Kennung da, und der Aufrufer verglich gegen den Text.
// Gezaehlt wird ueber ALLE_KATEGORIEN, nicht ueber eine handgeschriebene Liste.
export function summarizeChange(
  before: Partial<ProjectData>,
  after: Partial<ProjectData>,
  t: Translate = sourceText,
): string | null {
  const d = diffProjects(before as ProjectData, after as ProjectData, t);
  const parts: string[] = [];
  const geaendert = (what: string): string => format(t('diff.whatChanged', '{what} changed'), { what });
  for (const key of ALLE_KATEGORIEN) {
    const cd = d[key];
    const [sing, plur] = kategorieNamen(key, t);
    if (cd.added.length) parts.push(`+${cd.added.length} ${cd.added.length === 1 ? sing : plur}`);
    if (cd.removed.length) parts.push(`−${cd.removed.length} ${cd.removed.length === 1 ? sing : plur}`);
    if (cd.changed.length) parts.push(geaendert(`${cd.changed.length} ${cd.changed.length === 1 ? sing : plur}`));
  }
  if (parts.length === 0) return d.unnamed.length ? geaendert(d.unnamed.join(', ')) : null;
  return parts.slice(0, 3).join(', ');
}
