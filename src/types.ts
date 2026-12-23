// ── Fixture categories following real event-tech conventions ──
import type { DmxProtocol } from './core/universeIdentity';
import type { PhaseTemplate } from './core/powerDistribution';
import type { OrderTiming } from './core/retime';
import type { SceneActual } from './core/actuals';
import type { OrtArt } from './avplan/scene3d/sonne';
import type { Pose } from './avplan/scene3d/menschSkelett';
import type { Statur, Oberteil, Unterteil, Schuhe } from './avplan/scene3d/menschKoerper';
import type { WetterArt } from './avplan/scene3d/himmel';

export type FixtureCategory =
  | 'profile'        // Profilscheinwerfer / Ellipsoidal (ETC Source Four, Selecon)
  | 'fresnel'        // Stufenlinsenscheinwerfer
  | 'par'            // PAR-Scheinwerfer (PAR56, PAR64)
  | 'wash'           // LED-Wash (Flächenlicht)
  | 'spot'           // LED-Spot / PC-Spot
  | 'beam'           // Beam-Effekt (Sharpy etc.)
  | 'moving-wash'    // Moving Head Wash
  | 'moving-spot'    // Moving Head Spot
  | 'moving-beam'    // Moving Head Beam / BSW
  | 'blinder'        // Blinder / Strobe
  | 'cyc'            // Horizontleuchte / Cyclorama
  | 'flood'          // Fluter / Floodlight
  | 'followspot'     // Verfolger
  | 'led-panel'      // LED-Flächenleuchte (Aputure, ARRI Skypanel)
  | 'custom';

// ── Beam shape – not all fixtures project a circle ──
export type BeamShape =
  | 'circular'       // Profile, Moving Heads, PAR mit CP62
  | 'elliptical'     // PAR64 CP61/CP60, bestimmte Wash-Linsen
  | 'linear'         // Cyc-Leuchten, LED-Bars
  | 'rectangular';   // Blinder, Fluter

// ── Lens type describes optics ──
export type LensType =
  | 'fixed'          // feste Optik
  | 'zoom'           // variabler Zoom
  | 'interchangeable' // wechselbare Linsentuben (Source Four)
  | 'fresnel'        // Fresnellinse
  | 'pc'             // Plano-Convex
  | 'reflector';     // reiner Reflektor (PAR)

// ── Mount type for attachment compatibility ──
export type MountType =
  | 'bowens'         // Bowens S-Mount (Aputure LS, Godox, etc.)
  | 'prolock-bowens' // Aputure ProLock Bowens (backward compat w/ bowens)
  | 'junior'         // 1-1/8" Junior Pin
  | 'baby'           // 5/8" Baby Pin
  | 'clamp'          // Bügelklemme / C-Clamp
  | 'yoke'           // integriertes Joch (Moving Heads)
  | 'none';          // Kein austauschbarer Ansatz

// ── Photometric reference measurement ──
export interface PhotometricData {
  lux: number;         // measured illuminance
  distance: number;    // meters at which measured
  beamAngle?: number;  // beam angle at which measured (for zoom fixtures)
  colorTemp?: number;  // CCT at which measured
}

// ── Attachment / Modifier that mounts on a fixture ──
export interface Attachment {
  id: string;
  name: string;
  type: 'fresnel' | 'softbox' | 'reflector' | 'spotlight' | 'barndoors' | 'gel-frame' | 'diffusion' | 'snoot' | 'lantern';
  mountType: MountType;
  // Overrides when attached
  beamAngleOverride?: number;
  fieldAngleOverride?: number;
  zoomRangeOverride?: [number, number];
  beamShapeOverride?: BeamShape;
  lensTypeOverride?: LensType;
  photometricOverride?: PhotometricData; // measured with attachment on reference fixture
  weightAdditional: number; // kg added
}

// ── DMX: Betriebsmodus und Fussabdruck ───────────────────────────────
//
// Der teure Fehler bei DMX ist nicht der falsche Wert an EINER Stelle, es ist
// der Versatz: eine Kanalzahl daneben, und ab dem naechsten Geraet stimmt
// keine Adresse mehr. Deshalb steht der Modus im Modell und nicht im Kopf des
// Planers.

/**
 * Woher die Kanalzahl eines Modus stammt.
 *
 * Eine Kanalzahl ist eine BEHAUPTUNG ueber ein fremdes Geraet. Steht sie ohne
 * Quelle da, ist sie von einer abgelesenen nicht zu unterscheiden — dieselbe
 * Defektform, gegen die `specSource` weiter unten steht.
 *
 * `device` meint: am echten Geraet abgelesen (Display/Menue). `console` meint:
 * aus einem eingelesenen Pult-Patch uebernommen — das Pult weiss, womit es
 * tatsaechlich faehrt, und ist damit die staerkste Quelle im Haus.
 */
export type DmxModeOrigin = 'manual' | 'gdtf' | 'console' | 'device' | 'estimated';

/** Ein Betriebsmodus eines Geraets: wie er heisst und was er belegt. */
export interface DmxMode {
  /** Stabil je Geraetetyp. Der Plan speichert diese Id, nicht den Namen. */
  id: string;
  /** Wie der Modus am Geraet heisst, z. B. `Mode 1` oder `Standard 16bit`. */
  name: string;
  /** Fussabdruck IN DIESEM MODUS, in Kanaelen. Muss >= 1 sein. */
  channels: number;
  origin: DmxModeOrigin;
  /** Freitext zur Quelle: Seitenzahl, Dateiname, Pult-Export, Datum. */
  evidence?: string;
  /**
   * Was auf welchem Kanal liegt. Ohne Belegung kennt der Planer nur den
   * Fussabdruck; eingehendes DMX kann er dann nicht deuten.
   */
  layout?: DmxChannel[];
}

/**
 * Was ein Kanal steuert. Das Vokabular ist das, was der Planer darstellen
 * kann — alles andere (Gobo, Prisma, Steuerkanal) ist `other` und wird nur
 * gezaehlt, damit die Belegung lueckenlos bleibt.
 */
export type DmxAttribute =
  | 'dimmer' | 'shutter'
  | 'red' | 'green' | 'blue' | 'white' | 'amber' | 'lime' | 'uv'
  | 'cyan' | 'magenta' | 'yellow' | 'colorWheel'
  | 'cct' | 'zoom' | 'pan' | 'tilt'
  | 'other';

/** Ein Abschnitt eines Kanals, als Anteil am Vollausschlag (0..1). */
export interface DmxSlot {
  from: number;
  to: number;
  /** Farbe dieses Farbrad-Platzes, sRGB 0..1. */
  rgb?: [number, number, number];
}

export interface DmxChannel {
  attribute: DmxAttribute;
  /** Abstand des Grob-Bytes von der Startadresse, 0-basiert. */
  offset: number;
  /** Abstand des Fein-Bytes bei 16 bit. */
  fineOffset?: number;
  /**
   * Physikalischer Bereich von 0 bis Vollausschlag: Grad bei Pan/Tilt/Zoom,
   * Kelvin bei CCT. Fehlt er, gilt die Voreinstellung des Attributs.
   */
  range?: [number, number];
  /** Shutter: Bereiche, in denen er offen ist. Farbrad: die Plaetze. */
  slots?: DmxSlot[];
  label?: string;
}

export interface Fixture {
  id: string;
  name: string;
  manufacturer: string;
  category: FixtureCategory;
  wattage: number;
  /** 0 heisst: der Hersteller nennt keinen Lichtstrom. Gerechnet wird dann aus `photometric`. */
  lumens: number;
  // ── Photometric reference (lux at specific distance) ──
  photometric?: PhotometricData;           // bare/with standard reflector
  // ── Beam geometry ──
  beamAngle: number;      // 50 % peak (degrees) – the bright core (FWHM)
  fieldAngle: number;     // 10 % peak (degrees) – the usable beam edge
  cutoffAngle?: number;   // 2.5 % peak (degrees) – where the light effectively ends
  beamShape: BeamShape;
  beamRatioWH: number;    // width / height ratio for elliptical (1.0 = circular)
  lensType: LensType;
  zoomRange?: [number, number]; // min/max beam angle if zoom
  // ── Color ──
  colorTempRange?: [number, number]; // [min, max] Kelvin for bi-color / tunable white
  colorTemp: number;      // single CCT for fixed, 0 = full RGBW
  cri?: number;           // Color Rendering Index
  tlci?: number;          // Television Lighting Consistency Index
  // ── Physical ──
  weight: number;         // kg
  mountType: MountType;
  ipRating?: string;
  powerConnector?: string;
  /**
   * Fussabdruck OHNE Modusbegriff — die alte Angabe, EINE Zahl je Geraet.
   *
   * Sie bleibt, weil jeder gespeicherte Plan und jeder der Katalogeintraege
   * sie traegt; gelesen wird sie ueber `modesOf()`, das daraus einen Modus
   * mit `origin: 'estimated'` macht. Neue Angaben gehoeren nach `dmxModes`.
   */
  dmxChannels?: number;
  /**
   * Die Betriebsmodi dieses Geraetetyps.
   *
   * ─── WARUM EINE ZAHL NICHT REICHT (gemessen 2026-09-10) ─────────────────
   *
   * Ein Moving Head hat nicht EINEN Fussabdruck, sondern je Betriebsart
   * einen. Der Robin MegaPointe stand hier mit `dmxChannels: 30` — eine Zahl,
   * die fuer genau einen seiner Modi stimmen kann und fuer die anderen nicht.
   * Wer im Pult Modus A faehrt und im Plan mit der Zahl aus Modus B rechnet,
   * bekommt eine Adressliste, in der ab dem ZWEITEN Geraet jede Adresse
   * falsch ist, und zwar um genau den Unterschied der beiden Modi. Das faellt
   * nicht beim Patchen auf, sondern wenn das dritte Geraet auf einen Befehl
   * reagiert, der dem zweiten galt.
   *
   * Leer/fehlend heisst: ueber die Modi dieses Geraets ist nichts erklaert.
   * Dann gilt `dmxChannels` als EIN Modus unbekannter Herkunft — sichtbar
   * als solcher, nicht stillschweigend als gemessen.
   *
   * ─── VOKABULAR ──────────────────────────────────────────────────────────
   *
   * Deckungsgleich mit `@avplan/dmx-core` (`DmxModus`), das der Kabel-Planer
   * benutzt — dort deutsch benannt, hier englisch wie der Rest dieser Datei:
   *   `channels` = `kanaele` · `origin` = `herkunft` · `evidence` = `beleg`.
   * Die Wertemengen sind identisch, damit ein Plan, der zwischen den beiden
   * Apps hin und her geht, keinen Modus verliert.
   */
  dmxModes?: DmxMode[];
  // ── Attachments ──
  compatibleAttachments?: Attachment[];
  /**
   * Woher die Kenndaten stammen — Feldname -> Beleg.
   *
   * WARUM DAS FELD EXISTIERT. Die Datenblatt-Extraktion verlangt vom Modell
   * ausdruecklich zu JEDEM gelieferten Wert eine Quelle: ein woertliches
   * Zitat aus dem Datenblatt oder, wo der Wert nicht dort stand, eine als
   * „geschaetzt" gekennzeichnete Begruendung. Der Dialog zeigt diese Tabelle
   * auch an und hebt die Schaetzungen farblich hervor.
   *
   * Beim Speichern ging das alles verloren. Danach war eine GESCHAETZTE
   * Streuwinkel-Angabe nicht mehr von einer abgelesenen und beide nicht von
   * einer von Hand getippten zu unterscheiden — waehrend genau diese Zahl in
   * die Lichtberechnung und die 3D-Darstellung eingeht. Der Beleg war da und
   * wurde im letzten Schritt weggeworfen.
   *
   * `value` ist der Wert, DEN DER BELEG STUETZT. Aendert der Nutzer das Feld
   * danach von Hand, steht hier weiterhin der alte Wert — und die Anzeige
   * kann sagen, dass der Beleg nicht mehr passt, statt ihn stillschweigend
   * auf die neue Zahl zu beziehen.
   */
  specSource?: Record<string, { value: string; source: string }>;
  /**
   * Link auf das Herstellerdatenblatt. Die Geraetebibliothek nimmt ohne ihn
   * nichts an (ein Beleg, den niemand oeffnen kann, ist keiner) — deshalb
   * steht er am Profil selbst und nicht erst im Upload-Dialog: sonst waere er
   * beim naechsten automatischen Hochladen wieder weg.
   */
  datasheetUrl?: string;
  /**
   * Die PRODUKTSEITE des Herstellers — neben `datasheetUrl`, nicht statt.
   *
   * ─── ZWEI FELDER, ZWEI VERSCHIEDENE DINGE ────────────────────────────────
   *
   * `datasheetUrl` zeigt auf das Blatt, aus dem die Zahlen kommen: das PDF mit
   * der Tabelle. Das ist der staerkere Beleg, und wo es ihn gibt, gilt er.
   *
   * `manufacturerUrl` zeigt auf die Produktseite. Sie ist kein Ersatz — eine
   * Produktseite nennt selten alle Werte und aendert sich, wenn das Marketing
   * die Seite umbaut. Sie ist aber das, was ein Mensch aufmacht, wenn er
   * wissen will, ob es das Geraet noch gibt und was der Hersteller heute dazu
   * sagt. Und sie ist der Beleg, den der Kabel-Planer unter genau diesem Namen
   * fuehrt: ein Geraet, das dorthin wandert, verliert ihn an der Grenze nicht.
   *
   * BEIDE STEHEN NEBENEINANDER und nicht in einem Feld. Ein Feld, das mal ein
   * PDF und mal eine Produktseite enthaelt, sagt dem Leser nicht, was er
   * bekommt — und eine Auswertung, die „Beleg vorhanden" zaehlt, zaehlt dann
   * zweierlei als dasselbe.
   *
   * Fehlen beide, ist das eine AUSSAGE und keine Nachlaessigkeit: die
   * `Generic`-Bauformen (1-kW-Stufenlinse, PAR64) nennen keinen Hersteller und
   * koennen deshalb keines von beidem haben.
   */
  manufacturerUrl?: string;
}

/** Ein Beleg, dessen Wert nicht mehr zum Feld passt — der Nutzer hat es geaendert. */
export const isStaleSource = (
  entry: { value: string; source: string } | undefined,
  current: unknown,
): boolean => entry !== undefined && String(current) !== entry.value;

/**
 * Ein Beleg, der eine Schaetzung ist und keine Ablesung.
 *
 * BEIDE SCHREIBWEISEN, und das ist kein Schmuck. Der Prompt hier verlangt
 * „geschaetzt", der im multicam-planner verlangt „estimate:" — aber das
 * Datenblatt, das hier hineingereicht wird, ist oft englisch, und ein Modell
 * antwortet gern in der Sprache der Vorlage. Erkennt diese Funktion nur die
 * deutsche Form, geht eine englisch formulierte Schaetzung als BELEG durch:
 * genau der Fehler, gegen den das ganze Feld gebaut ist.
 *
 * Die Funktion ist mit der im multicam-planner Zeichen fuer Zeichen gleich.
 * In der Suite haelt `scripts/spec-source-vocabulary.mjs` das fest — die
 * beiden Kopien sind zweimal dieselbe Wahrheit, und zwei Orte laufen
 * auseinander, wenn niemand nachsieht. Sie sind es schon einmal: die
 * englische Haelfte kam zuerst nur im multicam-planner an.
 */
export const isEstimate = (entry: { source: string } | undefined): boolean =>
  entry !== undefined && /gesch(ä|ae)tzt|estimat/i.test(entry.source);

/**
 * Zu diesem Feld gibt es keine Herstellerangabe. Im Unterschied zur Schaetzung
 * ist hier nichts gerechnet: das Feld steht auf 0 oder auf einem Nachbarwert,
 * weil der Typ eine Zahl verlangt, und der Text sagt, auf welchem.
 */
export const isNotStated = (entry: { source: string } | undefined): boolean =>
  entry !== undefined && /^not stated\b/i.test(entry.source);

export interface PlacedFixture {
  id: string;
  fixture: Fixture;
  x: number;              // plan position meters
  y: number;
  mountingHeight: number; // meters above floor
  // ── Aim / Direction ──
  aimX: number;           // target on floor meters
  aimY: number;
  bodyRotation: number;   // housing rotation in degrees – controls elliptical beam orientation
  // ── Intensity ──
  dimming: number;        // 0–100 %
  currentBeamAngle?: number; // zoom override
  // ── Active modifier ──
  activeAttachmentId?: string; // id of currently mounted attachment
  // ── Color temperature setting ──
  currentColorTemp?: number;   // current CCT for tunable fixtures
  // ── Gel filters ──
  gelFilterIds?: string[];     // ids of mounted gel filters (from gelLibrary)
  // ── Barn doors (Flügeltore) – four flaps, closure 0 (open) … 1 (fully closed).
  //    Each flap cuts one side of the beam in the fixture's own frame. ──
  barnDoors?: { top: number; bottom: number; left: number; right: number };
  // ── Where the gels/diffusion physically sit ──
  //   'frame' – in the colour-frame runners at the lens (behind the doors):
  //             the barn-door cut stays crisp, but the gel sits closest to the
  //             lamp and runs hottest (shortest gel life).
  //   'front' – hung in front of the barn doors: the illuminated diffusion
  //             becomes the new, larger light source, so the cut is softened
  //             (with real frost it is largely defeated); the gel runs cooler
  //             and lasts longer. Defaults to 'frame'.
  gelPlacement?: 'frame' | 'front';
  // ── Patch / paperwork (instrument schedule, channel hookup) ──
  channel?: number;            // control / dimmer channel number
  unitNumber?: string;         // unit (instrument) number on its position
  /**
   * Welcher Modus dieser Leuchte gefahren wird — Id aus `fixture.dmxModes`.
   *
   * Er sitzt an der PLATZIERTEN Leuchte und nicht am Katalogeintrag, weil
   * zwei Geraete desselben Typs im selben Rig verschieden laufen duerfen:
   * die vier Mover im Gegenlicht im erweiterten Modus, die zwei auf dem
   * Boden im kleinen. Ein Modus am Typ waere fuer beide derselbe.
   *
   * Fehlt er, waehrend das Geraet Modi hat, ist der Fussabdruck UNBEKANNT —
   * nicht 0. Siehe `footprintOrNull()` in `core/patch.ts`.
   */
  dmxModeId?: string;
  universe?: number;           // DMX universe (1-based)
  dmxAddress?: number;         // DMX start address within the universe (1–512)
  purpose?: string;            // focus / purpose note ("Frontlicht Bühne")
  /**
   * Mischfarbe einer Farbwechsel-Leuchte (RGB/RGBW/CMY/Farbrad), sRGB 0..1.
   * Gesetzt, ersetzt sie CCT und Gele in der Darstellung. Kommt aus dem
   * Eigenschaftenfeld oder live aus dem DMX-Eingang (`core/dmxLive.ts`).
   */
  mixRgb?: [number, number, number];
  // ── Temporarily mute a single lamp without deleting it: it stops
  //    contributing to the heatmap and is drawn ghosted (still selectable). ──
  hidden?: boolean;
  // ── Focus session (Einleuchten): a per-fixture note ("Gesicht Solist, harte
  //    Kante") and a done flag, tracked live during the focus call. ──
  focusNote?: string;
  focused?: boolean;
}

// ── Scene / Look ─────────────────────────────────────────────────────
// A saved lighting state. Captures the adjustable per-fixture look (intensity,
// colour, zoom, gels, barn doors, mute) keyed by fixture id, so it can be
// recalled later. Focus/position (x, y, aim, height) belongs to the rig, not
// the look, and is intentionally not stored.
export interface SceneFixtureState {
  dimming: number;
  hidden?: boolean;
  currentColorTemp?: number;
  currentBeamAngle?: number;
  mixRgb?: [number, number, number];
  gelFilterIds?: string[];
  gelPlacement?: 'frame' | 'front';
  barnDoors?: { top: number; bottom: number; left: number; right: number };
}

export interface Scene {
  id: string;
  name: string;
  states: Record<string, SceneFixtureState>; // by fixture id
  /**
   * BEDARF 132 — die Szene, unter der diese haengt.
   *
   *   > Each song or segment carries its own sub-cues (intro, verse, chorus).
   *   > Changing the setlist means MANUALLY REORDERING EVERY COMPONENT.
   *
   * Beleg: `cpvalente/ontime#204` (2022-09-15), seit vier Jahren offen.
   *
   * Fehlt sie, steht die Szene oben. Der Ablauf ist damit ein Baum und keine
   * Liste — wer den Song verschiebt, verschiebt ihn mit allem, was unter ihm
   * haengt. Die Nummer („2.1") wird daraus GERECHNET und nicht gespeichert:
   * eine gespeicherte Nummer ist ab der ersten Verschiebung falsch, und zwar
   * still.
   */
  parentId?: string;
  /**
   * BEDARF 53 — die geplanten Zeiten dieses Eintrags.
   *
   * Gerechnet wird damit in `core/retime.ts`; hier steht nur, was erklaert
   * wurde. Fehlt das Feld, ist keine Dauer geplant — was etwas anderes ist
   * als „null Minuten geplant".
   */
  timing?: OrderTiming;
  /**
   * BEDARF 56 — was tatsaechlich passiert ist, mit einem Griff erfasst.
   *
   * ISO-Zeitpunkte und nicht Minuten: das Ist ist eine Tatsache ueber einen
   * Abend, der Plan ist relativ. Die Begruendung im Kopf von
   * `core/actuals.ts`; sie ist der Grund, warum das Verschieben des
   * Show-Beginns hier nichts umschreibt.
   */
  actual?: SceneActual;
}

// ── Person on stage ──
export type PersonPose = 'standing' | 'sitting';

export interface Person {
  id: string;
  x: number;            // meters
  y: number;            // meters
  height: number;       // meters (default 1.75)
  label: string;
  pose?: PersonPose;    // standing (default) or sitting; follows `posture` for plan and exchange
  facing?: number;      // direction the person looks, degrees in plan (0 = +X). Default 270 (−Y / downstage)
  /** Render pose from @avplan/scene3d; without it `pose` decides (stehen / sitzen). */
  posture?: Pose;
  /** Render look; unset fields get a stable variety from the person's id. */
  look?: PersonLook;
}

export interface PersonLook {
  build?: Statur;
  top?: Oberteil;
  bottom?: Unterteil;
  shoes?: Schuhe;
  /** 0 masculine … 1 feminine body shape. */
  feminine?: number;
  /** Hair below the hairline in m; 0 = bald. */
  hairLength?: number;
  skin?: string;
  hair?: string;
  topColor?: string;
  bottomColor?: string;
}

// ── Stage elements (Podeste) ──
export type StageElementType = 'podest-1x1' | 'podest-2x1' | 'custom';

export interface StageElement {
  id: string;
  type: StageElementType;
  x: number;            // meters (top-left corner)
  y: number;
  width: number;        // meters
  depth: number;        // meters
  height: number;       // meters – podest height (front edge for a ramp)
  height2?: number;     // meters – height at the far (back) edge; ≠ height ⇒ ramp/slope
  rotation: number;     // degrees
  // Free polygon stage: world-space outline. When present the element is drawn
  // as this polygon (x/y/width/depth are kept as its bounding box for picking).
  points?: { x: number; y: number }[];
  label: string;
}

export interface Shape {
  id: string;
  type: 'rect' | 'line' | 'measure';
  points: { x: number; y: number }[];
  label: string;
  color: string;
}

// ── Surface materials (floor & walls) – standard, tileable texture templates
//    tinted around a chosen base colour, used by the realistic (Render) view. ──
export type FloorPresetId = 'stage' | 'solid' | 'parquet' | 'planks' | 'concrete' | 'tiles' | 'carpet';
export type WallPresetId = 'solid' | 'plaster' | 'woodchip' | 'concrete' | 'brick';

// The room's floor finish (global). 'color' tints the chosen template.
export interface FloorMaterial {
  preset: FloorPresetId;
  color: string; // hex
}

// ── Window / glass opening cut into a wall ──
// An opening is positioned by its distance from the wall's (x1,y1) end and its
// vertical extent above the floor. Light (fixtures and the sun) passes through
// the opening; the glass pane is drawn translucent in the 3D view. A full-wall
// opening (start 0, width = wall length, sill 0, top = wall height) makes a
// glass front ("Glasfront").
export interface WallWindow {
  id: string;
  start: number;          // distance along the wall from (x1,y1) (meters)
  width: number;          // opening width along the wall run (meters)
  sill: number;           // bottom edge height above the floor (meters)
  top: number;            // top edge height above the floor (meters)
  transmittance: number;  // 0..1 fraction of light let through (clear glass ≈ 0.9)
  tint: string;           // glass colour (hex)
}

// ── Wall (architecture) – reflects light back into the room ──
export interface Wall {
  id: string;
  x1: number; y1: number;   // endpoints on the floor (meters)
  x2: number; y2: number;
  // Optional quadratic-Bézier control point → curved wall. Absent = straight.
  cx?: number; cy?: number;
  height: number;           // wall height (meters)
  reflectance: number;      // 0..1 diffuse reflectance (Reflexionsgrad)
  color: string;            // surface colour (hex) – tints the material template
  material?: WallPresetId;  // finish template (Render view); absent = 'plaster'
  // Window/glass openings cut into the wall. Absent/empty = solid wall.
  windows?: WallWindow[];
  label: string;
}

// ── Ceiling – a horizontal surface at a height that bounces light down ──
export interface Ceiling {
  id: string;
  points: { x: number; y: number }[]; // polygon outline (meters)
  height: number;           // height above the floor (meters)
  reflectance: number;      // 0..1 diffuse reflectance
  color: string;
  label: string;
}

// ── Placeable camera (a viewpoint you can "look through" in 3D) ──
export interface CameraView {
  id: string;
  x: number;            // position on the floor plan (meters)
  y: number;
  height: number;       // eye height above floor (meters)
  aimX: number;         // look-at point on the floor (meters)
  aimY: number;
  fov: number;          // vertical field of view (degrees) – the "focal length"
  label: string;
  /** Belichtung fuer den Belichtungsmesser am Motiv (#152). */
  exposure?: CameraExposure;
}

export interface CameraExposure {
  aperture: number;     // f-number
  iso: number;
  shutter: number;      // 1/x s
  nd: number;           // stops
}

// ── Arbeits-Notizen aus der Technischen Probe (Bedarf 71) ────────────
//
//   > Entering notes on the console during a live rehearsal is 'cumbersome',
//   > so a separate desktop app exists purely to write notes into an Eos show
//   > file over OSC […]. An open request asks for the opposite — store notes
//   > locally rather than in the show file.
//
// Belege: douglasfinlay/cue-note (README) und dessen Issues #11 und #7
// (2023-2024).
//
// WARUM NEBEN `focusNote` UND NICHT STATT DESSEN. `PlacedFixture.focusNote`
// ist die BESCHREIBUNG des Fokus („Gesicht Solist, harte Kante") mit einem
// Erledigt-Haken; sie gehoert zur Leuchte wie ihr Aim und wird beim
// Einleuchten ueberschrieben. Eine Arbeits-Notiz ist etwas anderes: sie ist
// ein VORGANG, es gibt mehrere davon je Leuchte, sie entstehen zu
// verschiedenen Zeiten, und sie haben einen Autor. Die eine in die andere zu
// pressen hiesse, beim zweiten Zuruf den ersten zu ueberschreiben.
//
// UND SIE BLEIBT IM EIGENEN PROJEKT. Das ist der Punkt des Belegs: cue-note
// schreibt in die Show-Datei des Pults. Diese Notizen gehen in KEINEN
// Fremdformat-Export (MVR, Venue-Austausch) -- `scripts/work-notes-check.ts`
// haelt das fest.
export type WorkNoteTarget =
  | { kind: 'fixture'; fixtureId: string }
  | { kind: 'truss'; trussId: string }
  | { kind: 'plan' };

export interface WorkNote {
  id: string;
  text: string;
  /** ISO-Zeitpunkt. Ohne ihn ist „was war zuerst" nach der Probe verloren. */
  at: string;
  /** Wer sie geschrieben hat. Optional -- geraten wird niemand. */
  by?: string;
  /** Abgearbeitet. Getrennt vom Text: der Text bleibt lesbar. */
  done?: boolean;
  target: WorkNoteTarget;
}

// ── Lux-Abnahme (#195) ──
/** Eine Messung vor Ort. Sie wird nie ueberschrieben. */
export interface LuxReading {
  id: string;
  /** ISO-Zeitpunkt der Eingabe. */
  at: string;
  lux: number;
  /** Sollwert, der bei dieser Messung galt. */
  target?: number;
  /** Lichtstand des Plans bei dieser Messung (`lightKey`). */
  plan: string;
}

export interface LuxPoint {
  id: string;
  name: string;
  x: number;          // plan position (m)
  y: number;
  z: number;          // height of the sensor above the floor (m)
  /** Blickrichtung des Messkopfs in Grad im Plan (0 = +X). Fehlt sie, zeigt er nach oben. */
  facing?: number;
  /** Sollwert in Lux; fehlt, solange keiner festgelegt ist. */
  target?: number;
  /** Woher der Sollwert kommt; fehlt bei einem von Hand eingetragenen. */
  targetBasis?: 'heatmap' | 'direct';
  /** Lichtstand, aus dem der Sollwert gerechnet wurde. */
  targetPlan?: string;
  readings: LuxReading[];
}

/** Eine Messreihe: Punkte in einer Lichtszene mit gemeinsamer Toleranz. */
export interface LuxSeries {
  id: string;
  name: string;
  /** Fehlt sie, gilt das gerade eingestellte Licht. */
  sceneId?: string;
  /** Erlaubte Abweichung in Prozent, in beide Richtungen. */
  tolerance: number;
  points: LuxPoint[];
}

// ── Truss / hanging position (rigging) ──
export interface Truss {
  id: string;
  x1: number;           // start point (meters)
  y1: number;
  x2: number;           // end point (meters)
  y2: number;
  height: number;       // trim height above floor (meters)
  capacity?: number;    // safe working load (kg); absent ⇒ a conservative default
  label: string;
}

/**
 * Die Werkzeuge der 2D-Ansicht.
 *
 * `marquee` kam 2026-09-09 dazu, zusammen mit der Umstellung der
 * Canvas-Steuerung auf die Belegung des cable-planners (Zug schiebt,
 * Shift+Zug zieht den Rahmen). Der Grund ist das Tablet: dort gibt es keine
 * Shift-Taste, und ohne dieses Werkzeug waere der Auswahlrahmen mit der
 * Umstellung fuer Touch-Bedienung verschwunden. `pan` bleibt aus dem
 * gespiegelten Grund — es schiebt auch dann, wenn der Finger auf einem
 * Objekt landet.
 */
export type Tool = 'select' | 'pan' | 'marquee' | 'rect' | 'line' | 'measure' | 'person' | 'stage' | 'stagepoly' | 'truss' | 'wall' | 'camera' | 'luxpoint';
export type ViewMode = '2d' | '3d';

export interface ViewTransform {
  offsetX: number;
  offsetY: number;
  scale: number; // pixels per meter
}

export interface FloorPlan {
  image: HTMLImageElement;
  src: string;             // data-URL of the rendered bitmap (for persistence / re-render)
  name: string;            // source file name
  widthMeters: number;     // real-world width the bitmap represents
  heightMeters: number;    // derived from width × aspect ratio
  naturalWidth: number;    // bitmap pixel width
  naturalHeight: number;   // bitmap pixel height
  offsetX: number;         // world position of the top-left corner (m)
  offsetY: number;
  opacity: number;         // 0..1
  locked: boolean;         // ignore pointer interaction when true
  // ── PDF source (optional) ──
  kind: 'image' | 'pdf';
  pageCount?: number;      // total pages for a PDF source
  pageIndex?: number;      // 0-based page currently shown
}

// ── Gel Filters (CTO, CTB, Frost) ──
export type GelType = 'CTO' | 'CTB' | 'frost' | 'diffusion' | 'color';

export interface GelFilter {
  id: string;
  name: string;
  brand: 'LEE' | 'Rosco';
  code: string;
  type: GelType;
  transmissionFactor: number;
  miredShift?: number;
  diffusionLevel?: number;
}

// ── Global sun (daylight) ──
// Drives a directional "sun" light in the 3D render and casts daylight onto the
// floor through the room's windows in the heat-map. The sun's position is
// computed from the location, date and time; `northDeg` says how the plan is
// oriented relative to true North.
export interface SunSettings {
  enabled: boolean;
  latitude: number;   // degrees (− south)
  longitude: number;  // degrees (− west)
  date: string;       // 'YYYY-MM-DD'
  time: string;       // 'HH:MM' local clock time
  northDeg: number;   // 0..360 — compass rotation of the plan ("up" = North at 0)
  /** Preset from ORTE or own coordinates; presets fix the time zone (Europe/Berlin). */
  place?: SunPlace;
  weather?: SunWeather;
}

export type SunPlace = OrtArt | 'custom';
export type SunWeather = WetterArt;

// ── Project save/load ──
export interface ProjectMeta {
  name: string;
  /** Central project number (`2026_NNN`), typed in or read from `.lzm-projekt.json`; missing in older files. */
  projectNumber?: string;
  author: string;
  version: string;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface ProjectData {
  meta: ProjectMeta;
  /**
   * BEDARF 147 — wie die Universe-Zahlen dieses Plans zu lesen sind.
   *
   * „Universe 2" heisst in sACN etwas anderes als in Art-Net, wo dieselbe
   * Zahl die Port-Address 0:0:2 ist — und ab 16 laufen die beiden Lesarten
   * auseinander. Der Beleg (`mvrdevelopment/spec#94`) nennt die Verwechslung
   * „the classic patch error".
   *
   * Optional, damit alte Projekte unveraendert laden: fehlt die Angabe, gilt
   * `DEFAULT_PROTOCOL` aus `core/universeIdentity.ts`. Die Leuchte behaelt
   * ihre `universe`-ZAHL; was fehlte, war nie ein zweites Feld an ihr,
   * sondern die Auskunft am Projekt.
   */
  dmxProtocol?: DmxProtocol;
  /**
   * BEDARF 141 — welche Phasen der Anschluss fuehrt, der dieses Rig speist.
   *
   * `computePower` teilte die Gesamtlast seit jeher durch drei — die Last
   * einer AUSGEGLICHENEN Anlage, also des Zustands, den niemand hat. Kreise
   * haengen an Steckplaetzen, Steckplaetze an Phasen, und den Automaten wirft
   * die schwerste Phase. Der Beleg (`jkarp7/showstack#41`, `#39`) nennt
   * AB/AC/ABC-Vorlagen ausdruecklich.
   *
   * Optional, damit alte Projekte unveraendert laden; fehlt die Angabe, gilt
   * `DEFAULT_TEMPLATE` — und das ist ABC, damit die Vorgabe KEINE vorhandene
   * Zahl aendert, sondern nur nachpruefbar macht, worauf sie beruhte.
   */
  phaseTemplate?: PhaseTemplate;
  fixtures: PlacedFixture[];
  /**
   * Bedarf 71 — Arbeits-Notizen aus der Probe. Optional: alte Projekte laden
   * sauber, und ein leeres Feld in jeder Datei waere Ballast.
   */
  workNotes?: WorkNote[];
  /** Lux-Abnahme vor Ort (#195). */
  luxSeries?: LuxSeries[];
  shapes: Shape[];
  persons: Person[];
  stageElements: StageElement[];
  customFixtures: Fixture[];
  fixtureGroups?: FixtureGroup[];
  trusses?: Truss[];
  walls?: Wall[];
  ceilings?: Ceiling[];
  scenes?: Scene[];
  cameras?: CameraView[];
  layers?: Layers;
  floor?: FloorMaterial; // room floor finish (Render view)
  sun?: SunSettings;     // global daylight (issue #28)
  // Imported building plan incl. its calibration; the bitmap is stored as a
  // data-URL (`src`) so the live HTMLImageElement can be rebuilt on load.
  floorPlan?: Omit<FloorPlan, 'image'>;
  /**
   * ADR-005 — Fremde .avplan-Domaenen (cameras/cabling), die light-planner nicht
   * bearbeitet. Sie gehoeren in die Projektdatei, nicht nur in einen React-Ref:
   * lagen sie nur dort, war jedes Speichern-und-neu-Oeffnen zwischen Import und
   * Export ein vollstaendiger Verlust des Kamera- und Kabelplans. Opak
   * durchgereicht, nie interpretiert.
   */
  avForeign?: {
    cameras?: unknown;
    cabling?: unknown;
    /** Slots, die das Format nicht benennt — unveraendert mitgefuehrt. */
    unknownDomains?: Record<string, unknown>;
  };
  /**
   * ADR-005 — Raum-Masse aus einem eingelesenen Venue, die light-planner nicht
   * modelliert.
   *
   * Light kennt keine Raumgroesse: es hat Waende, Podeste und einen kalibrierten
   * Gebaeudeplan, aber kein `widthM`/`heightM`. Der Export liess die beiden
   * Felder deshalb weg — und MultiCams Import setzt fuer ein fehlendes Mass
   * seinen Standard ein (20 × 12 m). Ein 30 × 18 m grosser Raum schrumpfte so
   * bei jedem Round-Trip durch light auf die Standardgroesse.
   *
   * Aus demselben Grund in der Datei wie `avForeign`: laege es nur im React-
   * State, waere jedes Speichern-und-neu-Oeffnen dazwischen genau der Verlust,
   * den das Feld verhindern soll.
   */
  venueForeign?: { widthM?: number; heightM?: number; name?: string };
  /**
   * ADR-005 — Personen-Felder aus einem eingelesenen Raum, die light nicht
   * modelliert (Breite, Objekt-Art, Farbe), je Personen-Id. Ohne sie wurde aus
   * einem MultiCam-Schlagzeug nach einem Round-Trip eine 0,5 m breite Person.
   */
  personForeign?: Record<string, import('./core/venueExchange').ForeignPersonFields>;
}

export interface FixtureGroup {
  id: string;
  label: string;
  fixtureIds: string[];
}

// ── Layers (Ebenen) – per-category visibility & lock, like Photoshop/Vectorworks.
//    Visibility is visual only (hidden walls/ceilings still affect the light calc);
//    a locked layer cannot be selected or edited on the canvas. ──
export type LayerKey =
  | 'fixtures' | 'persons' | 'trusses' | 'stage' | 'shapes' | 'ceilings' | 'walls' | 'floorPlan';

export interface LayerInfo { visible: boolean; locked: boolean }
export type Layers = Record<LayerKey, LayerInfo>;
