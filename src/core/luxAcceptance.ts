// ───────────────────────────────────────────────────────────────────────────
// Lux-Abnahme (#195): geplante gegen gemessene Beleuchtungsstaerke am selben Ort.
//
// Eine Messreihe gehoert zu einer Lichtszene (oder zum eingestellten Licht) und
// hat eine Toleranz. Ihre Punkte haben Ort, Hoehe und Ausrichtung des Messkopfs,
// einen Sollwert und beliebig viele Messungen.
//
// DREI REGELN
//  - Eine Messung wird nie ueberschrieben. Nach dem Nachleuchten kommt die
//    naechste dazu; jede traegt den Sollwert, gegen den sie gemessen wurde.
//  - Jede Messung traegt den Lichtstand (`plan`). Aendert sich das Licht im
//    Plan danach, gilt sie als frueherer Stand und entscheidet nichts mehr.
//  - Was fehlt, bleibt offen. Ohne Sollwert oder ohne Messung gibt es kein
//    Urteil, und bei 0 lx Soll keine Prozentzahl.
//
// REIN: keine Uhr, kein Store. Zeitpunkt und Kennung kommen vom Aufrufer.
// ───────────────────────────────────────────────────────────────────────────
import type {
  Ceiling, LuxPoint, LuxReading, LuxSeries, PlacedFixture, Scene, Wall,
} from '../types';
import {
  precomputeSurfaceSamples, sunLuxAt, sunSurfaceLux, surfaceLux, totalLux, type SunSurfaceInput,
} from './lightCalc';
import { fingerprint } from './documentStamp';
import type { DocumentTable } from './documentTables';

export const DEFAULT_TOLERANCE = 10;

export interface LightState {
  fixtures: PlacedFixture[];
  walls: Wall[];
  ceilings: Ceiling[];
  sun: SunSurfaceInput | null;
}

/** Die Leuchten, wie die Szene sie stellt. Ohne Szene: wie sie gerade stehen. */
export const sceneFixtures = (fixtures: readonly PlacedFixture[], scene?: Scene): PlacedFixture[] =>
  fixtures.map((f) => (scene?.states[f.id] ? { ...f, ...scene.states[f.id] } : f));

export interface PlannedLux {
  lux: number;
  /** `heatmap`: der Wert der Heatmap an dieser Stelle. `direct`: nur direktes Licht. */
  basis: 'heatmap' | 'direct';
}

/**
 * Der berechnete Wert am Messpunkt.
 *
 * Am Boden mit dem Messkopf nach oben ist es der Wert der Heatmap, samt
 * Reflexion von Waenden und Decken. In jeder anderen Lage kennt die Rechnung
 * nur direktes Licht; das sagt `basis`, statt es zu verschweigen.
 */
export function plannedLux(p: Pick<LuxPoint, 'x' | 'y' | 'z' | 'facing'>, light: LightState): PlannedLux {
  const { walls, ceilings, sun } = light;
  const lit = light.fixtures.filter((f) => !f.hidden);
  if (p.facing === undefined && p.z <= 0) {
    const samples = walls.length || ceilings.length ? precomputeSurfaceSamples(walls, ceilings, lit) : [];
    let lux = totalLux(lit, p.x, p.y, samples);
    if (sun && sun.altitude > 0 && sun.lux > 0) {
      lux += sunLuxAt(p.x, p.y, sun, walls) + (!walls.length && !ceilings.length ? sun.skyLux ?? 0 : 0);
    }
    return { lux, basis: 'heatmap' };
  }
  const a = ((p.facing ?? 0) * Math.PI) / 180;
  const n = p.facing === undefined ? { x: 0, y: 0, z: 1 } : { x: Math.cos(a), y: Math.sin(a), z: 0 };
  const lux = surfaceLux(lit, p.x, p.y, p.z, n.x, n.y, n.z)
    + (sun ? sunSurfaceLux(sun, walls, ceilings, p.x, p.y, p.z, n.x, n.y, n.z) : 0);
  return { lux, basis: 'direct' };
}

/** Felder einer Leuchte, die am Licht nichts aendern: Patch, Nummern, Notizen. */
const OHNE_LICHT = new Set([
  'channel', 'unitNumber', 'dmxModeId', 'universe', 'dmxAddress', 'purpose', 'focusNote', 'focused',
]);

/** Gleicher Inhalt, gleicher Text — auch wenn eine Szene die Felder in anderer Reihenfolge setzt. */
const stabil = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stabil).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${k}:${stabil(x)}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? '';
};

/** Kennung des Lichtstands. Verschiebt sich eine Leuchte, ist sie eine andere; ein neuer Patch zaehlt nicht. */
export function lightKey(light: LightState): string {
  const leuchten = [...light.fixtures]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !OHNE_LICHT.has(k))));
  return fingerprint(stabil([leuchten, light.walls, light.ceilings, light.sun]));
}

export type Verdict = 'inside' | 'outside' | 'open';

export interface Comparison {
  /** Ist minus Soll in Lux; fehlt, solange eines von beiden fehlt. */
  diff?: number;
  /** Abweichung in Prozent vom Soll; fehlt bei 0 lx Soll. */
  percent?: number;
  verdict: Verdict;
}

/** Vergleicht Ist gegen Soll. Bei 0 lx Soll gibt es nur die Differenz: eine Toleranz in Prozent traegt dort nicht. */
export function compare(target: number | undefined, actual: number | undefined, tolerance: number): Comparison {
  if (target === undefined || actual === undefined) return { verdict: 'open' };
  const diff = actual - target;
  if (target === 0) return { diff, verdict: 'open' };
  const percent = (diff / target) * 100;
  // 1e-9: 450 von 500 lx sind genau −10 % und liegen auf der Grenze, also drin.
  return { diff, percent, verdict: Math.abs(percent) <= tolerance + 1e-9 ? 'inside' : 'outside' };
}

/** Die juengste Messung zum heutigen Lichtstand. Aeltere Staende zaehlen nicht. */
export const currentReading = (p: LuxPoint, plan: string): LuxReading | undefined =>
  p.readings.filter((r) => r.plan === plan).sort((a, b) => b.at.localeCompare(a.at))[0];

export const pointResult = (p: LuxPoint, plan: string, tolerance: number): Comparison =>
  compare(p.target, currentReading(p, plan)?.lux, tolerance);

export interface SeriesCount { inside: number; outside: number; open: number }

export const countSeries = (s: LuxSeries, plan: string): SeriesCount => {
  const n: SeriesCount = { inside: 0, outside: 0, open: 0 };
  for (const p of s.points) n[pointResult(p, plan, s.tolerance).verdict] += 1;
  return n;
};

/** Haengt eine Messung an. Ungueltige Werte legen nichts an. */
export function addReading(p: LuxPoint, r: Omit<LuxReading, 'target'>): LuxPoint {
  if (!Number.isFinite(r.lux) || r.lux < 0) return p;
  return { ...p, readings: [...p.readings, { ...r, ...(p.target !== undefined ? { target: p.target } : {}) }] };
}

export interface AcceptanceLabels {
  header: string[];
  /** Szene ohne Zuordnung. */
  currentLook: string;
  missingScene: string;
  up: string;
  verdict: Record<Verdict, string>;
  basis: Record<'heatmap' | 'direct' | 'manual', string>;
  planCurrent: string;
  planEarlier: string;
}

const rund = (n: number | undefined, stellen: number): string => (n === undefined ? '' : n.toFixed(stellen));

/**
 * Das Abnahmeblatt: eine Zeile je Messung, eine offene Zeile je Punkt ohne
 * Messung. Verglichen wird mit dem Soll, das bei der Messung galt.
 */
export function acceptanceTable(
  series: readonly LuxSeries[],
  scenes: readonly Scene[],
  planOf: (s: LuxSeries) => string,
  l: AcceptanceLabels,
): DocumentTable {
  const rows: (string | number)[][] = [];
  for (const s of series) {
    const scene = s.sceneId === undefined ? l.currentLook : scenes.find((x) => x.id === s.sceneId)?.name ?? l.missingScene;
    const plan = planOf(s);
    for (const p of s.points) {
      const ort = [s.name, scene, p.name, p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2),
        p.facing === undefined ? l.up : `${Math.round(p.facing)}°`];
      const messungen: (LuxReading | undefined)[] = p.readings.length ? p.readings : [undefined];
      for (const r of messungen) {
        const soll = r ? r.target : p.target;
        const c = compare(soll, r?.lux, s.tolerance);
        rows.push([
          ...ort, rund(soll, 0), soll === undefined ? '' : l.basis[p.targetBasis ?? 'manual'], rund(r?.lux, 0),
          rund(c.diff, 0), rund(c.percent, 1), `±${s.tolerance}`, l.verdict[c.verdict],
          r?.at ?? '', r ? (r.plan === plan ? l.planCurrent : l.planEarlier) : '',
        ]);
      }
    }
  }
  return { header: l.header, rows };
}

const zahl = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: unknown, sonst: string): string => (typeof v === 'string' ? v : sonst);

/** Liest Messreihen aus einer Projektdatei; was unbrauchbar ist, faellt einzeln weg. */
export function normalizeLuxSeries(roh: unknown): LuxSeries[] {
  if (!Array.isArray(roh)) return [];
  return roh.flatMap((x, i): LuxSeries[] => {
    const s = x as Partial<LuxSeries> | null;
    if (!s || typeof s !== 'object') return [];
    const tolerance = zahl(s.tolerance);
    return [{
      id: text(s.id, `lux-${i}`),
      name: text(s.name, ''),
      ...(typeof s.sceneId === 'string' ? { sceneId: s.sceneId } : {}),
      tolerance: tolerance !== undefined && tolerance >= 0 ? tolerance : DEFAULT_TOLERANCE,
      points: (Array.isArray(s.points) ? s.points : []).flatMap((q, j): LuxPoint[] => {
        const [px, py] = [zahl(q?.x), zahl(q?.y)];
        if (px === undefined || py === undefined) return [];
        const target = zahl(q.target);
        const facing = zahl(q.facing);
        return [{
          id: text(q.id, `lux-${i}-${j}`),
          name: text(q.name, ''),
          x: px, y: py, z: Math.max(0, zahl(q.z) ?? 0),
          ...(facing !== undefined ? { facing } : {}),
          ...(target !== undefined && target >= 0 ? { target } : {}),
          ...(q.targetBasis === 'heatmap' || q.targetBasis === 'direct' ? { targetBasis: q.targetBasis } : {}),
          ...(typeof q.targetPlan === 'string' ? { targetPlan: q.targetPlan } : {}),
          readings: (Array.isArray(q.readings) ? q.readings : []).flatMap((r, k): LuxReading[] => {
            const lux = zahl(r?.lux);
            if (lux === undefined || lux < 0 || typeof r.at !== 'string') return [];
            const soll = zahl(r.target);
            return [{
              id: text(r.id, `lux-${i}-${j}-${k}`), at: r.at, lux, plan: text(r.plan, ''),
              ...(soll !== undefined ? { target: soll } : {}),
            }];
          }),
        }];
      }),
    }];
  });
}
