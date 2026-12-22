// ───────────────────────────────────────────────────────────────────────────
// Belichtungsmesser am Motiv (#152): was ein Handbelichtungsmesser vor dem
// Gesicht anzeigen wuerde, Messkopf in Blickrichtung.
//
// Gerechnet wird jede Leuchte in gerader Linie mit dem Strahlenmodell der
// Heatmap (Abstandsquadrat, Einfallswinkel, Gel, Torblende). Waende und Flags
// verdecken sie NICHT, und Reflexionen fehlen; die Oberflaeche sagt das dazu.
// Die Sonne geht wie ueberall durch Fenster und wird von Waenden verdeckt.
// ───────────────────────────────────────────────────────────────────────────
import type { CameraExposure, Ceiling, Person, PlacedFixture, StageElement, Wall } from '../types';
import { istSitzend, skelett } from '../avplan/scene3d/menschSkelett';
import { sunSurfaceLux, surfaceLux, type SunSurfaceInput } from './lightCalc';
import { postureOf } from './personLook';

/** 1 fc = 1 lm/ft², 1 ft = 0,3048 m. */
const LUX_PER_FOOTCANDLE = 1 / 0.3048 ** 2;
export const footcandles = (lux: number): number => lux / LUX_PER_FOOTCANDLE;

/** Groesse, fuer die `skelett` seine Masse nennt. */
const NORM = 1.75;
const SITZHOEHE = 0.45;

export interface FacePoint { x: number; y: number; z: number; nx: number; ny: number }

/** Mitte des Kopfs in der gewaehlten Pose, auf dem Podest, auf dem die Person steht. */
export function facePoint(p: Person, stage: readonly StageElement[]): FacePoint {
  const podest = stage.reduce((h, s) =>
    (p.x >= s.x && p.x <= s.x + s.width && p.y >= s.y && p.y <= s.y + s.depth ? Math.max(h, s.height) : h), 0);
  const pose = postureOf(p);
  const mass = p.height / NORM;
  // Die Sitzflaeche waechst nicht mit der Person, wie in der 3D-Ansicht.
  const z = podest + skelett(pose).kopf.y * mass + (istSitzend(pose) ? SITZHOEHE * (1 - mass) : 0);
  const a = ((p.facing ?? 270) * Math.PI) / 180;
  return { x: p.x, y: p.y, z, nx: Math.cos(a), ny: Math.sin(a) };
}

export interface SubjectReading {
  /** Leuchten, die am Motiv ankommen, die staerkste zuerst. */
  lamps: { id: string; lux: number }[];
  sun: number;
  total: number;
  /** Staerkste Leuchte : Summe der uebrigen Leuchten. Fehlt mit weniger als zwei. */
  ratio?: number;
}

/** Unter einem halben Lux zeigt die Liste ohnehin 0. */
const SPUERBAR = 0.5;

export function readSubject(
  at: FacePoint, fixtures: readonly PlacedFixture[], sun: SunSurfaceInput | null, walls: Wall[], ceilings: Ceiling[],
): SubjectReading {
  const alle = fixtures.map((f) => ({ id: f.id, lux: surfaceLux([f], at.x, at.y, at.z, at.nx, at.ny, 0) }));
  const lamps = alle.filter((l) => l.lux >= SPUERBAR).sort((a, b) => b.lux - a.lux);
  const tag = sun ? sunSurfaceLux(sun, walls, ceilings, at.x, at.y, at.z, at.nx, at.ny, 0) : 0;
  const rest = lamps.slice(1).reduce((s, l) => s + l.lux, 0);
  return {
    lamps,
    sun: tag,
    total: alle.reduce((s, l) => s + l.lux, 0) + tag,
    ...(rest > 0 ? { ratio: lamps[0].lux / rest } : {}),
  };
}

export const DEFAULT_EXPOSURE: CameraExposure = { aperture: 4, iso: 800, shutter: 50, nd: 0 };

/**
 * Kalibrierkonstante fuer Lichtmessung mit ebenem Messkopf nach ISO 2720
 * (zulaessig 240 bis 400). 250 ist der uebliche Wert; ein Geraet mit einer
 * anderen Konstante zeigt entsprechend verschoben an.
 */
const C = 250;

/** Beleuchtungsstaerke, bei der die Einstellung richtig belichtet: E = C·N² / (t·S), mal ND. */
export function luxForExposure(e: CameraExposure): number | undefined {
  if (!(e.aperture > 0 && e.iso > 0 && e.shutter > 0 && e.nd >= 0)) return undefined;
  return (C * e.aperture ** 2 * e.shutter * 2 ** e.nd) / e.iso;
}

/** Blendenstufen ueber (+) oder unter (−) der richtigen Belichtung. */
export function stopsOff(lux: number, e: CameraExposure): number | undefined {
  const soll = luxForExposure(e);
  return soll === undefined || !(lux > 0) ? undefined : Math.log2(lux / soll);
}
