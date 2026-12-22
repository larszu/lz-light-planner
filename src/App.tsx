import React, { useState, useCallback, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import type { PlacedFixture, Shape, Tool, Fixture, FloorPlan, ViewMode, Person, StageElement, ProjectMeta, ProjectData, FixtureGroup, Truss, Wall, Ceiling, Scene, SceneFixtureState, Layers, LayerKey, CameraView, FloorMaterial, SunSettings, LuxSeries, WorkNote, WorkNoteTarget } from './types';
import { DEFAULT_FLOOR } from './core/surfaceTextures';
import { addNote, normalizeWorkNotes, removeNote, toggleNote } from './core/workNotes';
import { DEFAULT_PROTOCOL, type DmxProtocol } from './core/universeIdentity';
import { DEFAULT_TEMPLATE, type PhaseTemplate } from './core/powerDistribution';
import { convexHull } from './core/geometry';
import { resolveSun, defaultSunSettings, normalizeSun } from './core/sun';
import TopBar from './components/TopBar';
import ToolRail from './components/ToolRail';
import SeitenPanel from './components/SeitenPanel';
import Dock from './components/Dock';
import StatusBar from './components/StatusBar';
import CanvasActions from './components/CanvasActions';
import PlanCanvas from './components/PlanCanvas';
import PropertyPanel from './components/PropertyPanel';
import ThreePointDialog from './components/ThreePointDialog';
import ProjectDialog, { saveProjectToStorage, deleteProjectFromStorage } from './components/ProjectDialog';
import VersionDialog from './components/VersionDialog';
import ChangesDialog from './components/ChangesDialog';
import { summarizeChange } from './core/diff';
import { saveVersion, versionsFor } from './utils/versionStore';
import { planContentFingerprint, stampForStand } from './core/documentStamp';
import FloorPlanPanel from './components/FloorPlanPanel';
import ScaleDialog from './components/ScaleDialog';
import ImageExportDialog, { type ImageExportChoice } from './components/ImageExportDialog';
import { withTitleLine } from './utils/imageTitle';
import { uniqueNames, type ViewSize } from './core/imageSize';
import { runImageExport } from './core/imageExport';
import PlotExportDialog, { type PlotExportWahl } from './components/PlotExportDialog';
import ScheduleDialog from './components/ScheduleDialog';
import DmxInputDialog from './components/DmxInputDialog';
import LuxAcceptanceDialog from './components/LuxAcceptanceDialog';
import { normalizeLuxSeries } from './core/luxAcceptance';
import { applyLive } from './core/dmxLive';
import { useDmxLive } from './store/dmxLiveStore';
import { autoPatch, findPatchConflicts } from './core/patch';
import { generate3PointLighting, generateAreaLighting } from './core/autoLighting';
import type { ThreePointConfig, AreaLightConfig, LightArea } from './core/autoLighting';
import AreaLightDialog from './components/AreaLightDialog';
import type { Scene3DHandle } from './components/Scene3D';
import { loadFloorPlanFile, renderPdfPage, type PdfPlanSource } from './utils/floorPlanLoader';
import { PlanDateiFehler, PLAN_BILD_MAX_BYTES, PLAN_PDF_MAX_BYTES } from './avplan/floorplan';
import { jpegToPdfBlob, dataUrlToBytes } from './utils/pdfExport';
import { seitenLayout } from './utils/plotPage';
import { composePlot } from './utils/plotExport';
import AboutDialog from './components/AboutDialog';
import UpdateDialog from './components/UpdateDialog';
import { checksOnStart, updatesBridge, type UpdateCheck } from './lib/updates';
import { Icon } from './components/Icon';
import InventoryDialog from './inventory/InventoryDialog';
import { withLegend } from './utils/heatmapLegend';
import { zipStore } from './core/mvrExport';
import { useHost } from './integration/hostContext';
import { toVenueExchange, parseVenueExchange, fromVenueExchange, mergeOwnVenueFields } from './core/venueExchange';
import { makeAvPlan, parseAvPlan, foreignDomainsField, avPlanImportWarning, pickUnknownDomains, type AvPlan } from './core/avplan';
import { foreignCamerasFrom, type ForeignCamera } from './core/foreignView';
import { APP_VERSION } from './version';
import { useUiStore } from './store/uiStore';
import { useProjectStore } from './store/projectStore';
import './App.css';
import { canParent, moveItem } from './core/runningOrder';
import { erfassen, type Griff } from './core/actuals';
import { useTranslation, format } from './i18n';
import { useDeviceLibrary } from './store/deviceLibraryStore';
import { projectTitle } from './utils/projectNumber';

export type PlanMode = 'none' | 'calibrate' | 'move';

// Der Lader (`@avplan/floorplan`) wirft Codes statt Saetzen, damit jeder
// Planer sie in seiner Sprache sagt. Ohne diese Uebersetzung stuende im
// Hinweis nur „typ" oder „zu-gross".
function planFehlerText(err: unknown, t: (key: string, en: string) => string): string {
  if (err instanceof PlanDateiFehler) {
    switch (err.code) {
      case 'typ':
      case 'pdf-nicht-verfuegbar':
        return t('app.floorPlanUnsupported', 'This file type cannot be used as a floor plan. Use an image (JPG, PNG, WebP, GIF, BMP, AVIF) or a PDF.');
      case 'zu-gross':
        return format(t('app.floorPlanTooLarge', 'The file is too large (images up to {image} MB, PDFs up to {pdf} MB).'), {
          image: String(PLAN_BILD_MAX_BYTES / 1024 / 1024),
          pdf: String(PLAN_PDF_MAX_BYTES / 1024 / 1024),
        });
      case 'lesen':
        return t('app.floorPlanReadFailed', 'The file could not be read.');
      case 'bild':
        return t('app.floorPlanImageFailed', 'The image could not be decoded.');
      case 'pdf':
        return format(t('app.floorPlanPdfFailed', 'The PDF could not be rendered: {reason}'), { reason: err.message });
    }
  }
  return err instanceof Error ? err.message : String(err);
}

const Scene3D = lazy(() => import('./components/Scene3D'));

let nextId = 1;
function uid(prefix: string) { return `${prefix}-${Date.now()}-${nextId++}`; }

const DEFAULT_LAYERS: Layers = {
  fixtures: { visible: true, locked: false },
  persons: { visible: true, locked: false },
  trusses: { visible: true, locked: false },
  stage: { visible: true, locked: false },
  shapes: { visible: true, locked: false },
  ceilings: { visible: true, locked: false },
  walls: { visible: true, locked: false },
  floorPlan: { visible: true, locked: false },
};

// The adjustable "look" of a fixture captured into / restored from a scene.
function captureLook(f: PlacedFixture): SceneFixtureState {
  return {
    dimming: f.dimming,
    hidden: f.hidden,
    currentColorTemp: f.currentColorTemp,
    currentBeamAngle: f.currentBeamAngle,
    mixRgb: f.mixRgb,
    gelFilterIds: f.gelFilterIds,
    gelPlacement: f.gelPlacement,
    barnDoors: f.barnDoors,
  };
}

/** Ein hinterlegter Plan, dessen Bild noch laedt oder sich nicht lesen laesst. */
type PlanImStand = Omit<FloorPlan, 'image'> & { image?: FloorPlan['image'] };

// Make a floor plan persistable: drop the live <img> and re-encode the bitmap
// as a size-capped JPEG so the calibration survives a save without blowing the
// localStorage quota. The scale/position fields are tiny and kept verbatim.
function serializeFloorPlan(fp: PlanImStand): Omit<FloorPlan, 'image'> {
  // Ohne Bild gibt es nichts neu zu rechnen: der hinterlegte Plan bleibt woertlich stehen.
  if (!fp.image) return fp;
  const MAX_EDGE = 1600;
  const scale = Math.min(1, MAX_EDGE / Math.max(fp.naturalWidth, fp.naturalHeight));
  const w = Math.max(1, Math.round(fp.naturalWidth * scale));
  const h = Math.max(1, Math.round(fp.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(fp.image, 0, 0, w, h);
  const { image: _omit, ...rest } = fp;
  // Ein schon verdichtetes Bild bleibt, wie es ist. Neu gerechnet wird es kaum
  // kleiner, verliert aber bei jedem Speichern und Oeffnen etwas Schaerfe.
  const neu = canvas.toDataURL('image/jpeg', 0.72);
  const behalten = scale === 1 && fp.src.startsWith('data:image/') && neu.length > fp.src.length * 0.9;
  return {
    ...rest,
    src: behalten ? fp.src : neu,
    naturalWidth: w,
    naturalHeight: h,
    pageCount: undefined, // PDF source isn't persisted → no page switching after reload
  };
}

const App: React.FC = () => {
  const { t, language } = useTranslation();
  // Name, solange das Projekt keinen hat — in Dateinamen und auf dem Blatt.
  const planName = t('plot.title', 'Light plan');
  const [fixtures, setFixtures] = useState<PlacedFixture[]>([]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  const [foreignCameras, setForeignCameras] = useState<ForeignCamera[]>([]);
  const [stageElements, setStageElements] = useState<StageElement[]>([]);
  const [customFixtures, setCustomFixtures] = useState<Fixture[]>([]);
  /**
   * Eingeklappte Seitenleisten — und die Wahl ueberlebt den Neustart.
   *
   * Im `cable-planner` liegt sie im `uiStore` und wird mitgespeichert; hier
   * ist `localStorage` der Weg, den dieses Repo ohnehin geht. Wer die Spalte
   * zuklappt, hat das fuer seine Arbeitsweise getan und nicht fuer eine
   * Sitzung.
   */
  const [dockZu, setDockZu] = useState(() => {
    try { return localStorage.getItem('lp-dock-zu') === '1'; } catch { return false; }
  });
  const [inspektorZu, setInspektorZu] = useState(() => {
    try { return localStorage.getItem('lp-inspektor-zu') === '1'; } catch { return false; }
  });
  const merke = (schluessel: string, wert: boolean) => {
    try { localStorage.setItem(schluessel, wert ? '1' : '0'); } catch { /* privates Fenster */ }
  };

  /**
   * B-77 — ist das Fenster zu schmal fuer vier nebeneinanderstehende Spalten?
   *
   * 820 px ist dieselbe Grenze, ab der die Kopfzeile in `App.css` nachgibt;
   * eine zweite Zahl waere ein zweiter Umbruchpunkt, und dann saehe die eine
   * Haelfte der Oberflaeche anders aus als die andere.
   *
   * Warum im Zustand und nicht als `@media`-Regel: die Spaltenbreiten stehen
   * als Inline-Stil am Element (sie haengen vom Zustand ab), und eine
   * Stilvorlage kaeme dagegen nur mit `!important` an. Eine Regel, die sich
   * mit ihrem eigenen Inline-Stil prueegelt, liest spaeter niemand richtig.
   */
  const [schmal, setSchmal] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 820px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 820px)');
    const folge = (e: MediaQueryListEvent) => setSchmal(e.matches);
    mq.addEventListener('change', folge);
    return () => mq.removeEventListener('change', folge);
  }, []);

  /**
   * Schmal beginnen beide Spalten ZU.
   *
   * Eine Spalte, die sich ueber die ganze Arbeitsflaeche legt, darf nicht der
   * erste Anblick sein — sonst startet die App auf dem Telefon mit einer
   * Bibliothek statt mit dem Plan. Auf dem Schreibtisch gilt weiter, was in
   * `localStorage` steht.
   *
   * Die Wahl wird hier NICHT gespeichert (siehe `onUmschalten` unten): wer
   * auf dem Telefon kurz die Bibliothek aufmacht, hat damit nichts ueber
   * seinen Schreibtisch gesagt.
   */
  useEffect(() => {
    if (schmal) {
      setDockZu(true);
      setInspektorZu(true);
      return;
    }
    try {
      setDockZu(localStorage.getItem('lp-dock-zu') === '1');
      setInspektorZu(localStorage.getItem('lp-inspektor-zu') === '1');
    } catch { /* privates Fenster — dann eben beide offen */ }
  }, [schmal]);

  const [activeTool, setActiveTool] = useState<Tool>('select');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [fixtureToPlace, setFixtureToPlace] = useState<Fixture | null>(null);
  // ── View / display settings live in the zustand uiStore ──
  const viewMode = useUiStore((s) => s.viewMode);
  const setViewMode = useUiStore((s) => s.setViewMode);
  const showHeatMap = useUiStore((s) => s.showHeatMap);
  const toggleHeatMap = useUiStore((s) => s.toggleHeatMap);
  const heatMapScale = useUiStore((s) => s.heatMapScale);
  const setHeatMapScale = useUiStore((s) => s.setHeatMapScale);
  const heatMapTarget = useUiStore((s) => s.heatMapTarget);
  const setHeatMapTarget = useUiStore((s) => s.setHeatMapTarget);
  const photoMode = useUiStore((s) => s.photoMode);
  const togglePhotoMode = useUiStore((s) => s.togglePhotoMode);
  const exposure = useUiStore((s) => s.exposure);
  const setExposure = useUiStore((s) => s.setExposure);
  const haze = useUiStore((s) => s.haze);
  const setHaze = useUiStore((s) => s.setHaze);
  const showBeams = useUiStore((s) => s.showBeams);
  const toggleBeams = useUiStore((s) => s.toggleBeams);
  const ambience = useUiStore((s) => s.ambience);
  const setAmbience = useUiStore((s) => s.setAmbience);
  const backdrop = useUiStore((s) => s.backdrop);
  const setBackdrop = useUiStore((s) => s.setBackdrop);
  const personScan = useUiStore((s) => s.personScan);
  const togglePersonScan = useUiStore((s) => s.togglePersonScan);
  const resetRender = useUiStore((s) => s.resetRender);
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [cameras, setCameras] = useState<CameraView[]>([]);
  const [floorPlan, setFloorPlan] = useState<PlanImStand | null>(null);
  const [cursorLux, setCursorLux] = useState<number | null>(null);
  const [showThreePointDialog, setShowThreePointDialog] = useState(false);
  const [projectDialogMode, setProjectDialogMode] = useState<'save' | 'load' | null>(null);
  const [projectMeta, setProjectMeta] = useState<ProjectMeta | undefined>(undefined);
  const [projectId, setProjectId] = useState<string>('proj-' + Date.now());
  const [fixtureGroups, setFixtureGroups] = useState<FixtureGroup[]>([]);
  const [trusses, setTrusses] = useState<Truss[]>([]);
  const [walls, setWalls] = useState<Wall[]>([]);
  const [ceilings, setCeilings] = useState<Ceiling[]>([]);
  const [floor, setFloor] = useState<FloorMaterial>(DEFAULT_FLOOR);
  const [sun, setSun] = useState<SunSettings>(defaultSunSettings);
  const resolvedSun = useMemo(() => resolveSun(sun), [sun]);
  // Position also while the sun is off for the heat-map: the sky backdrop shows it.
  const sunInfo = useMemo(() => {
    const r = resolveSun({ ...sun, enabled: true });
    return r ? { altitudeDeg: r.altitudeDeg, azimuthDeg: r.azimuthDeg } : null;
  }, [sun]);
  const [planMode, setPlanMode] = useState<PlanMode>('none');
  const [pendingCalibration, setPendingCalibration] = useState<{ meters: number; pivotX: number; pivotY: number } | null>(null);
  const snapStep = useUiStore((s) => s.snapStep);
  const toggleSnap = useUiStore((s) => s.toggleSnap);
  const showFocusNotes = useUiStore((s) => s.showFocusNotes);
  const toggleFocusNotes = useUiStore((s) => s.toggleFocusNotes);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [dmxInOpen, setDmxInOpen] = useState(false);
  const [areaLightOpen, setAreaLightOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  // Beim Start wird nur geprueft, und nur wenn der Nutzer es eingeschaltet hat
  // (#196). Ein Dialog kommt allein, wenn es etwas Neues gibt.
  const [updateDialog, setUpdateDialog] = useState<{ initial?: UpdateCheck } | null>(null);
  const closeUpdateDialog = useCallback(() => setUpdateDialog(null), []);
  useEffect(() => {
    if (!checksOnStart()) return;
    void updatesBridge()?.check().then((r) => {
      if (r.state === 'available') setUpdateDialog((offen) => offen ?? { initial: r });
    });
  }, []);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [scenes, setScenes] = useState<Scene[]>([]);
  // BEDARF 71 — Arbeits-Notizen aus der Probe. Sie gehoeren in die EIGENE
  // Projektdatei, nicht in die Show-Datei eines Pults (cue-note #11/#7).
  const [workNotes, setWorkNotes] = useState<WorkNote[]>([]);
  // Lux-Abnahme (#195). `luxPlaceId` ist die Messreihe, fuer die der naechste
  // Klick im Plan einen Punkt setzt.
  const [luxSeries, setLuxSeries] = useState<LuxSeries[]>([]);
  const [luxOpen, setLuxOpen] = useState(false);
  const [luxPlaceId, setLuxPlaceId] = useState<string | undefined>();
  const closeLux = useCallback(() => setLuxOpen(false), []);
  // BEDARF 147 — wie die Universe-Zahlen dieses Plans zu lesen sind. Am
  // PROJEKT, nicht an der Leuchte: die Zahl an der Leuchte ist richtig, sie
  // war nur unbestimmt. Voreinstellung `sacn`, weil `autoPatch` flach ab 1
  // zaehlt — Art-Net als Vorgabe behauptete eine Gateway-Einstellung, die
  // niemand gemacht hat.
  const [dmxProtocol, setDmxProtocol] = useState<DmxProtocol>(DEFAULT_PROTOCOL);
  // BEDARF 141 — welche Phasen der Anschluss fuehrt. Auch das ist eine Aussage
  // ueber die Anlage und nicht ueber die Leuchte: die Vorgabe ABC aendert
  // keine vorhandene Zahl, sie macht nur nachpruefbar, worauf sie beruhte.
  const [phaseTemplate, setPhaseTemplate] = useState<PhaseTemplate>(DEFAULT_TEMPLATE);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  // Look present just before a scene was switched on, so it can be switched off.
  const preSceneRef = useRef<Record<string, SceneFixtureState> | null>(null);
  const pdfDocRef = useRef<PdfPlanSource | null>(null);
  // Zaehlt jedes Laden. Ein Bild oder eine PDF-Seite, die erst danach
  // fertig wird, gehoert zum vorigen Projekt und darf hier nicht mehr landen.
  const ladungRef = useRef(0);
  /**
   * Einen hinterlegten Hallenplan uebernehmen. Er steht SOFORT im Stand, nur
   * sein Bild kommt nach. Wartete der ganze Plan auf das Bild, stuende bis dahin
   * der des vorigen Projekts da — und bei einem unlesbaren Bild fuer immer.
   */
  const ladeHallenplan = useCallback((plan: ProjectData['floorPlan'] | null) => {
    const ladung = ++ladungRef.current;
    pdfDocRef.current = null;
    setFloorPlan(plan ? { ...plan, image: undefined } : null);
    if (!plan) return;
    const img = new Image();
    img.onload = () => {
      if (ladung !== ladungRef.current) return;
      setFloorPlan((prev) => (prev && !prev.image ? { ...prev, image: img } : prev));
    };
    img.src = plan.src;
  }, []);
  const clipboardRef = useRef<PlacedFixture[]>([]);
  const scene3DRef = useRef<Scene3DHandle>(null);
  const exportCounterRef = useRef(1);
  const defaultMountingHeight = 6;
  const host = useHost(); // platform seam: files / export / AI

  // ── Undo / Redo ──
  interface Snapshot { fixtures: PlacedFixture[]; persons: Person[]; stageElements: StageElement[]; shapes: Shape[]; fixtureGroups: FixtureGroup[]; trusses: Truss[]; walls: Wall[]; ceilings: Ceiling[] }
  const historyRef = useRef<Snapshot[]>([]);
  const futureRef = useRef<Snapshot[]>([]);
  const lastPushRef = useRef(0);
  const stateRef = useRef<Snapshot>({ fixtures, persons, stageElements, shapes, fixtureGroups, trusses, walls, ceilings });
  stateRef.current = { fixtures, persons, stageElements, shapes, fixtureGroups, trusses, walls, ceilings };

  const pushHistory = useCallback(() => {
    if (historyRef.current.length >= 50) historyRef.current.shift();
    historyRef.current.push({ ...stateRef.current });
    futureRef.current = [];
    lastPushRef.current = Date.now();
  }, []);

  const pushHistoryThrottled = useCallback(() => {
    if (Date.now() - lastPushRef.current > 400) pushHistory();
  }, [pushHistory]);

  const restoreSnapshot = useCallback((snap: Snapshot) => {
    setFixtures(snap.fixtures);
    setPersons(snap.persons);
    setStageElements(snap.stageElements);
    setShapes(snap.shapes);
    setFixtureGroups(snap.fixtureGroups);
    setTrusses(snap.trusses);
    setWalls(snap.walls);
    setCeilings(snap.ceilings);
  }, []);

  // Move `count` steps in one direction (jump-to in the history timeline). The
  // intermediate states are moved onto the opposite stack so redo/undo stays
  // consistent. count = 1 is a normal single undo/redo.
  const logPrefixRef = useRef<'undo' | 'redo' | null>(null);
  const restoreMany = useCallback((dir: 'undo' | 'redo', count: number) => {
    const from = dir === 'undo' ? historyRef.current : futureRef.current;
    const to = dir === 'undo' ? futureRef.current : historyRef.current;
    const n = Math.min(count, from.length);
    if (n <= 0) return;
    to.push({ ...stateRef.current });
    for (let i = 0; i < n - 1; i++) to.push(from.pop()!);
    logPrefixRef.current = dir;
    restoreSnapshot(from.pop()!);
  }, [restoreSnapshot]);

  const handleUndo = useCallback(() => restoreMany('undo', 1), [restoreMany]);
  const handleRedo = useCallback(() => restoreMany('redo', 1), [restoreMany]);

  // ── Activity log (Protokoll) ──────────────────────────────────────────────
  // A timestamped, append-only trail of edits this session. Derived from the
  // document state itself (no per-handler wiring): when the plan changes, the
  // change is summarised and logged. Consecutive identical labels (e.g. a drag)
  // are coalesced, and project loads are suppressed.
  interface LogEntry { time: number; label: string }
  const [activityLog, setActivityLog] = useState<LogEntry[]>([]);
  const prevDocRef = useRef<Snapshot>(stateRef.current);
  const suppressLogRef = useRef(true); // skip the initial mount + loads
  useEffect(() => {
    if (suppressLogRef.current) { suppressLogRef.current = false; prevDocRef.current = stateRef.current; return; }
    const dir = logPrefixRef.current; logPrefixRef.current = null;
    const base = summarizeChange(prevDocRef.current, stateRef.current, t);
    prevDocRef.current = stateRef.current;
    if (base === null && !dir) return; // no detectable change
    const text = base ?? t('dlg.chg.changed', 'Changed');
    const label = dir === 'undo' ? format(t('dlg.chg.undone', '↶ Undone: {what}'), { what: text })
      : dir === 'redo' ? format(t('dlg.chg.redone', '↷ Redone: {what}'), { what: text })
      : text;
    setActivityLog((log) => {
      const last = log[log.length - 1];
      if (last && last.label === label && Date.now() - last.time < 1500) {
        return [...log.slice(0, -1), { time: Date.now(), label }]; // coalesce
      }
      const next = [...log, { time: Date.now(), label }];
      return next.length > 200 ? next.slice(next.length - 200) : next;
    });
  }, [fixtures, persons, stageElements, shapes, fixtureGroups, trusses, walls, ceilings, t]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      else if (e.key === 'y' || e.key === 'Z' || (e.key === 'z' && e.shiftKey)) { e.preventDefault(); handleRedo(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleUndo, handleRedo]);

  // Escape cancels a pending placement and leaves plan-edit modes.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setPlanMode('none'); setFixtureToPlace(null); setActiveTool((v) => (v === 'luxpoint' ? 'select' : v)); } };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);
  useEffect(() => { if (viewMode === '3d') setPlanMode('none'); setCursorLux(null); }, [viewMode]);

  // Switching to any drawing/placement tool cancels a pending fixture drop,
  // so the tool isn't swallowed by the place-on-click handler.
  const handleToolChange = useCallback((t: Tool) => {
    setActiveTool(t);
    if (t !== 'select') { setFixtureToPlace(null); setPlanMode('none'); }
  }, []);

  // ── Selection helpers ──
  const selectedId = selectedIds.size === 1 ? [...selectedIds][0] : null;
  const handleSelect = useCallback((id: string | null, ctrlKey = false) => {
    if (id === null) { setSelectedIds(new Set()); return; }
    setSelectedIds((prev) => {
      if (ctrlKey) {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      }
      return new Set([id]);
    });
  }, []);

  // ── Fixture handlers ──
  const handleSelectFixtureToPlace = useCallback((f: Fixture) => {
    setFixtureToPlace((prev) => (prev?.id === f.id ? null : f));
    setActiveTool('select');
  }, []);

  const createPlacedFixture = useCallback((fixture: Fixture, x: number, y: number): PlacedFixture => ({
    id: uid('pf'),
    fixture,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    mountingHeight: defaultMountingHeight,
    aimX: Math.round(x * 10) / 10,
    aimY: Math.round(y * 10) / 10,
    dimming: 100,
    bodyRotation: 0,
  }), [defaultMountingHeight]);

  const handlePlaceFixture = useCallback((fixture: Fixture, x: number, y: number) => {
    pushHistory();
    const placed = createPlacedFixture(fixture, x, y);
    setFixtures((prev) => [...prev, placed]);
    setSelectedIds(new Set([placed.id]));
  }, [createPlacedFixture]);

  const handleDropFixture = useCallback((fixture: Fixture, x: number, y: number) => {
    pushHistory();
    const placed = createPlacedFixture(fixture, x, y);
    setFixtures((prev) => [...prev, placed]);
    setSelectedIds(new Set([placed.id]));
    setFixtureToPlace(null);
  }, [createPlacedFixture]);

  const handleMoveFixture = useCallback((id: string, x: number, y: number) => {
    pushHistoryThrottled();
    setFixtures((prev) => {
      const target = prev.find((f) => f.id === id);
      if (!target) return prev;
      const dx = x - target.x, dy = y - target.y;
      // Move all selected fixtures together if the dragged one is in the selection
      const moveIds = selectedIds.has(id) ? selectedIds : new Set([id]);
      return prev.map((f) => {
        if (!moveIds.has(f.id)) return f;
        if (f.id === id) return { ...f, x, y, aimX: f.aimX + dx, aimY: f.aimY + dy };
        return { ...f, x: f.x + dx, y: f.y + dy, aimX: f.aimX + dx, aimY: f.aimY + dy };
      });
    });
  }, [selectedIds]);

  const handleUpdateFixture = useCallback((id: string, updates: Partial<PlacedFixture>) => {
    pushHistoryThrottled();
    setFixtures((prev) => prev.map((f) => (f.id === id ? { ...f, ...updates } : f)));
  }, [pushHistoryThrottled]);

  const handleMoveAim = useCallback((id: string, aimX: number, aimY: number) => {
    pushHistoryThrottled();
    setFixtures((prev) => prev.map((f) => (f.id === id ? { ...f, aimX, aimY } : f)));
  }, [pushHistoryThrottled]);

  // ── Person handlers ──
  const handleAddPerson = useCallback((x: number, y: number) => {
    pushHistory();
    const p: Person = { id: uid('per'), x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, height: 1.75, label: '', pose: 'standing', facing: 270 };
    setPersons((prev) => [...prev, p]);
    setSelectedIds(new Set([p.id]));
  }, []);

  const handleMovePerson = useCallback((id: string, x: number, y: number) => {
    pushHistoryThrottled();
    setPersons((prev) => prev.map((p) => (p.id === id ? { ...p, x, y } : p)));
  }, [pushHistoryThrottled]);

  const handleUpdatePerson = useCallback((id: string, updates: Partial<Person>) => {
    pushHistoryThrottled();
    setPersons((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  }, [pushHistoryThrottled]);

  // ── Stage element handlers ──
  const handleAddStageElement = useCallback((x: number, y: number, width = 1, depth = 1) => {
    pushHistory();
    const r = (v: number) => Math.round(v * 10) / 10;
    const se: StageElement = {
      id: uid('stg'), type: width === 1 && depth === 1 ? 'podest-1x1' : 'custom',
      x: r(x), y: r(y),
      width: Math.max(0.2, r(width)), depth: Math.max(0.2, r(depth)),
      height: 0.4, rotation: 0, label: '',
    };
    setStageElements((prev) => [...prev, se]);
    setSelectedIds(new Set([se.id]));
  }, []);

  const handleMoveStageElement = useCallback((id: string, x: number, y: number) => {
    pushHistoryThrottled();
    setStageElements((prev) => prev.map((s) => {
      if (s.id !== id) return s;
      // A polygon stage shifts all its outline points with the bounding box.
      if (s.points) { const dx = x - s.x, dy = y - s.y; return { ...s, x, y, points: s.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) }; }
      return { ...s, x, y };
    }));
  }, [pushHistoryThrottled]);

  // ── Placeable cameras ──
  const handleAddCamera = useCallback((x: number, y: number) => {
    pushHistory();
    const cam: CameraView = { id: uid('cam'), x, y, height: 1.6, aimX: x, aimY: Math.round((y + 6) * 10) / 10, fov: 50, label: '' };
    setCameras((prev) => [...prev, cam]);
    setSelectedIds(new Set([cam.id]));
  }, [pushHistory]);
  const handleAddLuxPoint = useCallback((x: number, y: number) => {
    setLuxSeries((prev) => prev.map((r) => (r.id === luxPlaceId
      ? { ...r, points: [...r.points, { id: uid('luxp'), name: `P${r.points.length + 1}`, x, y, z: r.points[r.points.length - 1]?.z ?? 0, readings: [] }] }
      : r)));
    setActiveTool('select');
    setLuxOpen(true);
  }, [luxPlaceId]);
  const handleMoveCamera = useCallback((id: string, x: number, y: number) => {
    pushHistoryThrottled();
    setCameras((prev) => prev.map((c) => (c.id === id ? { ...c, x, y } : c)));
  }, [pushHistoryThrottled]);
  const handleMoveCameraAim = useCallback((id: string, aimX: number, aimY: number) => {
    pushHistoryThrottled();
    setCameras((prev) => prev.map((c) => (c.id === id ? { ...c, aimX, aimY } : c)));
  }, [pushHistoryThrottled]);
  const handleUpdateCamera = useCallback((id: string, updates: Partial<CameraView>) => {
    pushHistoryThrottled();
    setCameras((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  }, [pushHistoryThrottled]);
  const handleLookThroughCamera = useCallback((id: string) => {
    const cam = cameras.find((c) => c.id === id);
    if (!cam) return;
    setViewMode('3d');
    // Scene3D loads lazily; retry until its imperative handle is ready.
    const tryLook = (n = 0) => {
      if (scene3DRef.current) scene3DRef.current.lookThroughCamera(cam);
      else if (n < 60) setTimeout(() => tryLook(n + 1), 50);
    };
    tryLook();
  }, [cameras]);

  const handleAddStagePolygon = useCallback((points: { x: number; y: number }[]) => {
    if (points.length < 3) return;
    pushHistory();
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const r = (v: number) => Math.round(v * 10) / 10;
    const se: StageElement = {
      id: uid('stg'), type: 'custom',
      x: r(minX), y: r(minY), width: Math.max(0.1, r(maxX - minX)), depth: Math.max(0.1, r(maxY - minY)),
      height: 0.4, rotation: 0, points: points.map((p) => ({ x: r(p.x), y: r(p.y) })), label: '',
    };
    setStageElements((prev) => [...prev, se]);
    setSelectedIds(new Set([se.id]));
  }, [pushHistory]);

  const handleUpdateStageElement = useCallback((id: string, updates: Partial<StageElement>) => {
    pushHistoryThrottled();
    setStageElements((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)));
  }, [pushHistoryThrottled]);

  // ── Truss / hanging position handlers ──
  const handleAddTruss = useCallback((x1: number, y1: number, x2: number, y2: number) => {
    pushHistory();
    const t: Truss = { id: uid('trs'), x1, y1, x2, y2, height: defaultMountingHeight, label: '' };
    setTrusses((prev) => [...prev, t]);
    setSelectedIds(new Set([t.id]));
  }, [defaultMountingHeight]);

  const handleMoveTruss = useCallback((id: string, dx: number, dy: number) => {
    pushHistoryThrottled();
    setTrusses((prev) => prev.map((t) => (t.id === id
      ? { ...t, x1: Math.round((t.x1 + dx) * 10) / 10, y1: Math.round((t.y1 + dy) * 10) / 10, x2: Math.round((t.x2 + dx) * 10) / 10, y2: Math.round((t.y2 + dy) * 10) / 10 }
      : t)));
  }, [pushHistoryThrottled]);

  const handleUpdateTruss = useCallback((id: string, updates: Partial<Truss>) => {
    pushHistoryThrottled();
    setTrusses((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  }, [pushHistoryThrottled]);

  // ── Wall handlers (architecture with reflectance / colour) ──
  const handleAddWall = useCallback((x1: number, y1: number, x2: number, y2: number) => {
    pushHistory();
    const w: Wall = { id: uid('wall'), x1, y1, x2, y2, height: 3, reflectance: 0.5, color: '#c9c4b8', label: '' };
    setWalls((prev) => [...prev, w]);
    setSelectedIds(new Set([w.id]));
  }, []);

  const handleMoveWall = useCallback((id: string, dx: number, dy: number) => {
    pushHistoryThrottled();
    const r = (v: number) => Math.round(v * 10) / 10;
    setWalls((prev) => prev.map((w) => (w.id === id
      ? { ...w, x1: r(w.x1 + dx), y1: r(w.y1 + dy), x2: r(w.x2 + dx), y2: r(w.y2 + dy),
          cx: w.cx != null ? r(w.cx + dx) : undefined, cy: w.cy != null ? r(w.cy + dy) : undefined }
      : w)));
  }, [pushHistoryThrottled]);

  const handleUpdateWall = useCallback((id: string, updates: Partial<Wall>) => {
    pushHistoryThrottled();
    setWalls((prev) => prev.map((w) => (w.id === id ? { ...w, ...updates } : w)));
  }, [pushHistoryThrottled]);

  // ── Ceilings ──
  const handleUpdateCeiling = useCallback((id: string, updates: Partial<Ceiling>) => {
    pushHistoryThrottled();
    setCeilings((prev) => prev.map((c) => (c.id === id ? { ...c, ...updates } : c)));
  }, [pushHistoryThrottled]);

  // Auto-generate a ceiling that spans all walls (convex hull of wall points).
  const handleGenerateCeiling = useCallback(() => {
    if (walls.length === 0) return;
    const pts = walls.flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]);
    const hull = convexHull(pts);
    if (hull.length < 3) return;
    const h = Math.max(3, ...walls.map((w) => w.height));
    pushHistory();
    const ceiling: Ceiling = {
      id: uid('ceil'), points: hull, height: Math.round(h * 10) / 10,
      reflectance: 0.6, color: '#d8d4c8', label: t('diff.c.ceiling', 'Ceiling'),
    };
    // Replace any existing auto-ceiling rather than stacking duplicates.
    setCeilings([ceiling]);
    setSelectedIds(new Set([ceiling.id]));
  }, [walls, pushHistory, t]);

  // ── Delete any element ──
  const handleDelete = useCallback((id: string) => {
    pushHistory();
    setFixtures((prev) => prev.filter((f) => f.id !== id));
    setPersons((prev) => prev.filter((p) => p.id !== id));
    setStageElements((prev) => prev.filter((s) => s.id !== id));
    setShapes((prev) => prev.filter((s) => s.id !== id));
    setTrusses((prev) => prev.filter((t) => t.id !== id));
    setWalls((prev) => prev.filter((w) => w.id !== id));
    setCeilings((prev) => prev.filter((c) => c.id !== id));
    setCameras((prev) => prev.filter((c) => c.id !== id));
    setFixtureGroups((prev) => prev.map((g) => ({ ...g, fixtureIds: g.fixtureIds.filter((fid) => fid !== id) })).filter((g) => g.fixtureIds.length > 0));
    setSelectedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
  }, []);

  useEffect(() => {
    const handler = (e: Event) => handleDelete((e as CustomEvent).detail);
    window.addEventListener('lp-delete', handler);
    return () => window.removeEventListener('lp-delete', handler);
  }, [handleDelete]);

  // ── Auto-lighting ──
  const handleAutoThreePoint = useCallback(() => {
    const targetPersons = selectedId ? persons.filter((p) => p.id === selectedId) : persons;
    if (targetPersons.length === 0) return;
    pushHistory();
    const newFixtures = targetPersons.flatMap((p) => generate3PointLighting(p, defaultMountingHeight, {
      targetLux: heatMapTarget,
    }));
    setFixtures((prev) => [...prev, ...newFixtures]);
  }, [persons, selectedId, defaultMountingHeight, heatMapTarget, pushHistory]);

  const handleAutoThreePointForPerson = useCallback((personId: string) => {
    const person = persons.find((p) => p.id === personId);
    if (!person) return;
    pushHistory();
    const newFixtures = generate3PointLighting(person, defaultMountingHeight, {
      targetLux: heatMapTarget,
    });
    setFixtures((prev) => [...prev, ...newFixtures]);
  }, [persons, defaultMountingHeight, heatMapTarget]);

  const handleAutoThreePointConfigured = useCallback((config: ThreePointConfig) => {
    const targetPersons = selectedId ? persons.filter((p) => p.id === selectedId) : persons;
    if (targetPersons.length === 0) return;
    pushHistory();
    const newFixtures = targetPersons.flatMap((p) =>
      generate3PointLighting(p, defaultMountingHeight, config),
    );
    setFixtures((prev) => [...prev, ...newFixtures]);
    setShowThreePointDialog(false);
  }, [persons, selectedId, defaultMountingHeight, pushHistory]);

  // Pick the area to light: selected rectangle > selected stage > all stage > persons.
  const computeLightArea = useCallback((): LightArea | null => {
    const selRect = shapes.find((s) => s.type === 'rect' && selectedIds.has(s.id) && s.points.length === 2);
    if (selRect) {
      const [a, b] = selRect.points;
      return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
    }
    const selS = stageElements.filter((s) => selectedIds.has(s.id));
    const useS = selS.length ? selS : stageElements;
    if (useS.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const s of useS) { minX = Math.min(minX, s.x); minY = Math.min(minY, s.y); maxX = Math.max(maxX, s.x + s.width); maxY = Math.max(maxY, s.y + s.depth); }
      return { minX, minY, maxX, maxY };
    }
    if (persons.length) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of persons) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
      return { minX: minX - 2, minY: minY - 2, maxX: maxX + 2, maxY: maxY + 2 };
    }
    return null;
  }, [shapes, stageElements, persons, selectedIds]);

  const lightArea = computeLightArea();

  const handleAreaLight = useCallback((cfg: AreaLightConfig) => {
    const area = computeLightArea();
    if (!area) return;
    pushHistory();
    const newFixtures = generateAreaLighting(area, { ...cfg, mountingHeight: defaultMountingHeight });
    setFixtures((prev) => [...prev, ...newFixtures]);
    setAreaLightOpen(false);
  }, [computeLightArea, defaultMountingHeight, pushHistory]);

  // ── Group / Ungroup / Rotate ──
  const handleGroupSelection = useCallback(() => {
    const selFixtureIds = fixtures.filter((f) => selectedIds.has(f.id)).map((f) => f.id);
    if (selFixtureIds.length < 2) return;
    pushHistory();
    const group: FixtureGroup = { id: uid('grp'), label: format(t('app.newGroup', 'Group {n}'), { n: fixtureGroups.length + 1 }), fixtureIds: selFixtureIds };
    setFixtureGroups((prev) => [...prev, group]);
  }, [fixtures, selectedIds, fixtureGroups.length, pushHistory, t]);

  /**
   * BEDARF 139 — eine Gruppe bekommt einen Namen.
   *
   * Bis hierher hiessen Gruppen „Gruppe 3" — durchnummeriert, nie benannt,
   * ausserhalb der Zeichenflaeche unsichtbar. Genau das beschreibt der Beleg
   * (`mvrdevelopment/spec#295`): die Struktur ist da, sie ueberlebt die
   * Uebergabe nicht, und dann tippt sie jemand am Pult, im Visualisierer und
   * im Medienserver noch einmal. Ein Name ist die Haelfte davon; die andere
   * ist das Gruppen-Blatt im Ablauf-Dialog.
   */
  const handleRenameGroup = useCallback((id: string, label: string) => {
    pushHistory();
    setFixtureGroups((prev) => prev.map((g) => (g.id === id ? { ...g, label } : g)));
  }, [pushHistory]);

  const handleUngroupSelection = useCallback(() => {
    pushHistory();
    setFixtureGroups((prev) => prev.filter((g) => !g.fixtureIds.some((id) => selectedIds.has(id))));
  }, [selectedIds, pushHistory]);

  const handleRotateSelectionAroundPerson = useCallback((angleDeg: number) => {
    // Find the first selected person as pivot, or first person in project
    const pivotPerson = persons.find((p) => selectedIds.has(p.id)) ?? persons[0];
    if (!pivotPerson) return;
    pushHistory();
    const cx = pivotPerson.x, cy = pivotPerson.y;
    const rad = (angleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);
    setFixtures((prev) => prev.map((f) => {
      if (!selectedIds.has(f.id)) return f;
      const dx = f.x - cx, dy = f.y - cy;
      const adx = f.aimX - cx, ady = f.aimY - cy;
      return {
        ...f,
        x: Math.round((cx + dx * cosA - dy * sinA) * 10) / 10,
        y: Math.round((cy + dx * sinA + dy * cosA) * 10) / 10,
        aimX: Math.round((cx + adx * cosA - ady * sinA) * 10) / 10,
        aimY: Math.round((cy + adx * sinA + ady * cosA) * 10) / 10,
      };
    }));
  }, [persons, selectedIds]);

  // Expand selection to include all grouped fixtures
  const handleSelectWithGroups = useCallback((id: string | null, ctrlKey = false) => {
    if (id === null) { setSelectedIds(new Set()); return; }
    // Find if this fixture belongs to a group
    const group = fixtureGroups.find((g) => g.fixtureIds.includes(id));
    if (group && !ctrlKey) {
      setSelectedIds(new Set(group.fixtureIds));
    } else if (group && ctrlKey) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        const allIn = group.fixtureIds.every((fid) => next.has(fid));
        if (allIn) { group.fixtureIds.forEach((fid) => next.delete(fid)); }
        else { group.fixtureIds.forEach((fid) => next.add(fid)); }
        return next;
      });
    } else {
      handleSelect(id, ctrlKey);
    }
  }, [fixtureGroups, handleSelect]);

  // ── Auto-align / distribute ──
  // Select a set of ids at once (box / marquee selection from the canvas).
  const handleSelectMany = useCallback((ids: string[], additive: boolean) => {
    setSelectedIds((prev) => {
      if (additive) { const next = new Set(prev); ids.forEach((id) => next.add(id)); return next; }
      return new Set(ids);
    });
  }, []);

  // ── Align selected elements on an axis (X / Y / Z=mounting height) ──
  const handleAlign = useCallback((axis: 'x' | 'y' | 'z') => {
    const selF = fixtures.filter((f) => selectedIds.has(f.id));
    if (axis === 'z') {
      if (selF.length < 2) return;
      pushHistory();
      const z = Math.round((selF.reduce((s, f) => s + f.mountingHeight, 0) / selF.length) * 10) / 10;
      setFixtures((prev) => prev.map((f) => (selectedIds.has(f.id) ? { ...f, mountingHeight: z } : f)));
      return;
    }
    const selP = persons.filter((p) => selectedIds.has(p.id));
    const selS = stageElements.filter((s) => selectedIds.has(s.id));
    const vals = [...selF.map((f) => f[axis]), ...selP.map((p) => p[axis]), ...selS.map((s) => s[axis])];
    if (vals.length < 2) return;
    pushHistory();
    const target = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    if (selF.length) setFixtures((prev) => prev.map((f) => {
      if (!selectedIds.has(f.id)) return f;
      const d = target - f[axis];
      return axis === 'x' ? { ...f, x: target, aimX: f.aimX + d } : { ...f, y: target, aimY: f.aimY + d };
    }));
    if (selP.length) setPersons((prev) => prev.map((p) => (selectedIds.has(p.id) ? { ...p, [axis]: target } : p)));
    if (selS.length) setStageElements((prev) => prev.map((s) => (selectedIds.has(s.id) ? { ...s, [axis]: target } : s)));
  }, [fixtures, persons, stageElements, selectedIds, pushHistory]);

  // ── Evenly distribute the selected fixtures (or all, if none multi-picked) ──
  const distributeFixtures = useCallback((axis: 'x' | 'y') => {
    const sel = fixtures.filter((f) => selectedIds.has(f.id));
    const target = sel.length >= 2 ? sel : fixtures;
    if (target.length < 2) return;
    pushHistory();
    const sorted = [...target].sort((a, b) => a[axis] - b[axis]);
    const min = sorted[0][axis], max = sorted[sorted.length - 1][axis];
    const step = (max - min) / (sorted.length - 1);
    const idMap = new Map(sorted.map((f, i) => [f.id, Math.round((min + i * step) * 10) / 10]));
    setFixtures((prev) => prev.map((f) => {
      const v = idMap.get(f.id);
      if (v === undefined) return f;
      const d = v - f[axis];
      return axis === 'x' ? { ...f, x: v, aimX: f.aimX + d } : { ...f, y: v, aimY: f.aimY + d };
    }));
  }, [fixtures, selectedIds, pushHistory]);
  const handleDistributeH = useCallback(() => distributeFixtures('x'), [distributeFixtures]);
  const handleDistributeV = useCallback(() => distributeFixtures('y'), [distributeFixtures]);

  // ── BEDARF 71 — Arbeits-Notizen ──
  //
  // Id und Zeitpunkt entstehen HIER und nicht im Dialog: der Dialog ist rein,
  // und eine Uhr in einer reinen Funktion waere ein Test, der morgen anders
  // ausgeht. `by` bleibt leer, solange niemand einen Namen genannt hat --
  // geraten wird kein Autor.
  const handleAddNote = useCallback((target: WorkNoteTarget, text: string) => {
    setWorkNotes((prev) =>
      addNote(prev, {
        id: `wn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        at: new Date().toISOString(),
        target,
      }),
    );
  }, []);
  const handleToggleNote = useCallback((id: string) => setWorkNotes((prev) => toggleNote(prev, id)), []);
  const handleRemoveNote = useCallback((id: string) => setWorkNotes((prev) => removeNote(prev, id)), []);

  // ── Project save/load ──
  const handleSaveProject = useCallback((meta: ProjectMeta) => {
    const data: ProjectData = {
      meta,
      // BEDARF 147 — die Lesart geht IMMER mit in die Datei, auch wenn sie
      // die Vorgabe ist. Ein Plan, der sie verschweigt, laesst „Universe 2"
      // wieder offen; ausgeschrieben sagt die Datei selbst, wie sie zu lesen
      // ist — auch bei dem, der sie in vier Jahren oeffnet.
      dmxProtocol,
      phaseTemplate,
      fixtures,
      shapes,
      persons,
      stageElements,
      customFixtures,
      fixtureGroups,
      trusses,
      walls,
      ceilings,
      scenes,
      // BEDARF 71 — nur schreiben, wenn es welche gibt: ein leeres Feld in
      // jeder Datei waere Ballast (dieselbe Regel wie bei den Fremd-Domaenen).
      ...(workNotes.length > 0 ? { workNotes } : {}),
      ...(luxSeries.length > 0 ? { luxSeries } : {}),
      cameras,
      layers,
      floor,
      sun,
      floorPlan: floorPlan ? serializeFloorPlan(floorPlan) : undefined,
      // ADR-005 — dieselben drei Felder wie im Dateipfad (handleSaveToFile).
      // Sie fehlten hier, und das war kein harmloser Unterschied: beim Laden
      // setzt handleLoadProject die Refs aus GENAU diesen Feldern zurueck.
      // Ein Speichern aufs Geraet und spaeteres Laden loeschte damit still
      // die Kamera-, Kabel- und Raum-Daten, die ueber .avplan hereinkamen --
      // der naechste Export schrieb sie als undefined. Verlustfrei-oder-laut
      // heisst: hier verlustfrei.
      ...foreignDomainsField(preservedDomainsRef.current),
      ...(Object.keys(preservedVenueRef.current).length > 0
        ? { venueForeign: preservedVenueRef.current }
        : {}),
      ...(Object.keys(preservedPersonsRef.current).length > 0
        ? { personForeign: preservedPersonsRef.current }
        : {}),
    };
    try {
      saveProjectToStorage(projectId, meta, data, t);
      setProjectMeta(meta);
      setProjectDialogMode(null);
    } catch (err) {
      window.alert(`${t('app.saveFailed', 'Could not save the project:')}\n${err instanceof Error ? err.message : err}`);
    }
  }, [fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups, trusses, walls, ceilings, scenes, workNotes, luxSeries, dmxProtocol, phaseTemplate, cameras, layers, floor, sun, floorPlan, projectId, t]);

  const handleLoadProject = useCallback((data: ProjectData, keepId?: string) => {
    historyRef.current = [];
    futureRef.current = [];
    suppressLogRef.current = true;       // don't log the bulk state swap
    setActivityLog([{ time: Date.now(), label: format(t('app.loaded', 'Project loaded: {name}'), { name: data.meta?.name ?? '' }).trim() }]);
    // ADR-005 — was die Datei an fremden Domaenen mitbringt, kommt zurueck in
    // den Ref, damit der naechste .avplan-Export sie wieder mitgibt. Eine Datei
    // ohne sie setzt zurueck: sonst leckten die Domaenen des zuletzt geoeffneten
    // Projekts in das naechste.
    preservedDomainsRef.current = { ...(data.avForeign ?? {}) };
    preservedVenueRef.current = { ...(data.venueForeign ?? {}) };
    preservedPersonsRef.current = { ...(data.personForeign ?? {}) };
    setFixtures(data.fixtures);
    setShapes(data.shapes);
    setPersons(data.persons);
    setStageElements(data.stageElements);
    setCustomFixtures(data.customFixtures);
    setFixtureGroups(data.fixtureGroups ?? []);
    setTrusses(data.trusses ?? []);
    setWalls(data.walls ?? []);
    setCeilings(data.ceilings ?? []);
    setScenes(data.scenes ?? []);
    setWorkNotes(normalizeWorkNotes(data.workNotes));
    setLuxSeries(normalizeLuxSeries(data.luxSeries));
    // BEDARF 147 — fehlt die Angabe, gilt die Vorgabe. NICHT das zuletzt
    // Eingestellte: sonst laege die Lesart am Rechner statt an der Datei, und
    // dieselbe Datei hiesse bei zwei Leuten zweierlei.
    setDmxProtocol(data.dmxProtocol ?? DEFAULT_PROTOCOL);
    setPhaseTemplate(data.phaseTemplate ?? DEFAULT_TEMPLATE);
    setActiveSceneId(null);
    preSceneRef.current = null;
    setCameras(data.cameras ?? []);
    setLayers(data.layers ?? DEFAULT_LAYERS);
    setFloor(data.floor ?? DEFAULT_FLOOR);
    setSun(normalizeSun(data.sun));
    // Restore the building plan + its calibration (rebuild the live image).
    ladeHallenplan(data.floorPlan);
    setPlanMode('none');
    setProjectMeta(data.meta);
    // Die Projekt-Identitaet: `keepId` gesetzt heisst "dasselbe Projekt", nur
    // mit anderem Inhalt (aus der Geraete-Liste geladen, oder eine Version
    // wiederhergestellt). Ohne `keepId` ist es wirklich ein neues Projekt
    // (.avplan-Import, Datei-Import) und bekommt eine frische Id.
    //
    // WARUM DAS ZAEHLT. Vorher wurde hier IMMER eine neue Id erzeugt. An
    // `projectId` haengen aber die Versions-Schnappschuesse
    // (`versionStore.saveVersion(projectId, …)`) und die Zuordnung beim
    // Speichern (`saveProjectToStorage` dedupliziert ueber die Id). Das kostete
    // drei Dinge auf einmal:
    //   1. Eine Version wiederherstellen machte alle uebrigen Versionen
    //      desselben Projekts sofort unerreichbar -- ohne Neustart.
    //   2. Nach jedem App-Start waren alle Schnappschuesse verwaist.
    //   3. Laden + Bearbeiten + Speichern legte einen ZWEITEN Eintrag in der
    //      Geraete-Liste an, statt den bestehenden zu aktualisieren.
    setProjectId(keepId ?? 'proj-' + Date.now());
    setSelectedIds(new Set());
    setProjectDialogMode(null);
  }, [ladeHallenplan, t]);

  // ── Venue-Austausch: exportiert den geteilten Raum (Wände, Bühne, Personen,
  // Floor-Plan) als neutrale .venue.json, die auch der MultiCam-Planner liest.
  // ADR-005 — Raum-Masse, die light nicht modelliert. Light hat Waende, Podeste
  // und einen kalibrierten Gebaeudeplan, aber kein widthM/heightM. Der Export
  // liess die beiden Felder weg, MultiCams Import setzt fuer ein fehlendes Mass
  // seinen Standard (20 x 12 m) ein — ein 30 x 18 m grosser Raum schrumpfte also
  // bei jedem Round-Trip durch light. Aufheben und unveraendert zurueckgeben.
  const preservedVenueRef = useRef<{ widthM?: number; heightM?: number; name?: string }>({});
  // ADR-005 — dito je Person: MultiCam kennt an dieser Stelle allgemeine
  // Buehnen-Objekte (Schlagzeug, Rednerpult, Stuhl) mit Breite, Art und Farbe.
  // Light kennt nur Figuren; ohne Aufheben wurde aus dem Schlagzeug eine
  // 0,5 m breite Person.
  const preservedPersonsRef = useRef<Record<string, import('./core/venueExchange').ForeignPersonFields>>({});

  const handleExportVenue = useCallback(async () => {
    const fp = floorPlan ? (() => { const { image: _img, ...rest } = floorPlan; return rest; })() : null;
    const ex = toVenueExchange({
      venueName: projectMeta?.name,
      persons, walls, stageElements, floorPlan: fp,
      appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
      venueForeign: preservedVenueRef.current,
      personForeign: preservedPersonsRef.current,
    });
    const safe = (projectMeta?.name || 'venue').replace(/[^a-zA-Z0-9_-]+/g, '_');
    await host.saveProjectFile(JSON.stringify(ex, null, 2), `${safe}.venue.json`);
  }, [floorPlan, persons, walls, stageElements, projectMeta, host]);

  // ── Gesamtprojekt (.avplan): verlustfreier Austausch aller drei Domaenen.
  // Light bearbeitet "lighting" nativ, reicht "cameras"/"cabling" 1:1 durch.
  // `unknownDomains` sind Slots, die das FORMAT nicht benennt — eine kuenftige
  // Audio- oder Rigging-Domaene. Sie gingen bisher in jeder Richtung still
  // verloren; jetzt reisen sie unveraendert mit.
  const preservedDomainsRef = useRef<{
    cameras?: unknown;
    cabling?: unknown;
    unknownDomains?: Record<string, unknown>;
  }>({});

  const handleExportAvplan = useCallback(async () => {
    const fp = floorPlan ? (() => { const { image: _img, ...rest } = floorPlan; return rest; })() : null;
    const now = new Date().toISOString();
    const venue = toVenueExchange({
      venueName: projectMeta?.name, persons, walls, stageElements, floorPlan: fp,
      appVersion: APP_VERSION, exportedAt: now,
      venueForeign: preservedVenueRef.current,
      personForeign: preservedPersonsRef.current,
    }).venue;
    const avplan = makeAvPlan({
      app: 'light-planner', appVersion: APP_VERSION, exportedAt: now, venue,
      domains: {
        lighting: {
          meta: projectMeta ?? { name: planName, author: '', version: '1.0', createdAt: now, updatedAt: now },
          // BEDARF 147 — auch hier: die .avplan traegt die Lesart mit, sonst
          // verliert der Weg ueber die Suite genau die Angabe, die den
          // Patch-Fehler verhindert.
          dmxProtocol,
          phaseTemplate,
          fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups,
          trusses, walls, ceilings, scenes, cameras, layers, floor, sun,
          // BEDARF 71 — die .avplan ist die EIGENE Datei-Familie der Suite,
          // nicht die Show-Datei eines Pults. Hier gehoeren die Notizen hin.
          ...(workNotes.length > 0 ? { workNotes } : {}),
          ...(luxSeries.length > 0 ? { luxSeries } : {}),
          floorPlan: floorPlan ? serializeFloorPlan(floorPlan) : undefined,
        } satisfies ProjectData,
        // Fremde Slots zuerst, damit ein gleichnamiger fremder Slot nie den
        // eigenen ueberschreiben kann.
        ...(preservedDomainsRef.current.unknownDomains ?? {}),
        cameras: preservedDomainsRef.current.cameras,
        cabling: preservedDomainsRef.current.cabling,
      },
    });
    const safe = (projectMeta?.name || t('sch.file.plan', 'light-plan')).replace(/[^a-zA-Z0-9_-]+/g, '_');
    await host.saveProjectFile(JSON.stringify(avplan, null, 2), `${safe}.avplan`);
  }, [floorPlan, persons, walls, stageElements, projectMeta, host, fixtures, shapes, customFixtures, fixtureGroups, trusses, ceilings, scenes, workNotes, luxSeries, dmxProtocol, phaseTemplate, cameras, layers, floor, sun, planName, t]);

  const handleImportAvplan = useCallback(async () => {
    const res = await host.openProjectFile();
    if (!res) return;
    let avplan: AvPlan;
    try {
      avplan = parseAvPlan(res.text, t);
    } catch (e) {
      window.alert(format(t('import.avplanFailed', 'Importing the .avplan file failed: {reason}'), { reason: e instanceof Error ? e.message : String(e) }));
      return;
    }
    const r = fromVenueExchange({
      kind: 'venue-exchange', formatVersion: 1, app: avplan.app,
      appVersion: avplan.appVersion, exportedAt: avplan.exportedAt, venue: avplan.venue,
    });
    // ADR-005, Regel 3 — der Import ersetzt das offene Projekt, und ohne
    // lighting-Domaene durch ein LEERES. `handleNew` fragt seit jeher nach,
    // bevor es Inhalt verwirft; der gefaehrlichere Weg fragte nicht.
    const warnung = avPlanImportWarning(avplan.domains.lighting !== undefined, {
      fixtures: fixtures.length, trusses: trusses.length, scenes: scenes.length,
      walls: walls.length, stageElements: stageElements.length, shapes: shapes.length,
      ceilings: ceilings.length, persons: persons.length, hasFloorPlan: !!floorPlan,
    }, t);
    if (warnung && !window.confirm(warnung)) return;
    const now = new Date().toISOString();
    const lighting = avplan.domains.lighting as ProjectData | undefined;
    const base: ProjectData = lighting ?? {
      meta: { name: avplan.venue.name || planName, author: '', version: '1.0', createdAt: now, updatedAt: now },
      fixtures: [], shapes: [], persons: [], stageElements: [], customFixtures,
      fixtureGroups: [], trusses: [], walls: [], ceilings: [], scenes: [],
      cameras: [], layers: DEFAULT_LAYERS, floor: DEFAULT_FLOOR, sun: defaultSunSettings(),
    };
    // Lighting-Domaene nativ laden (alle Lampen-Details) + geteilten Raum
    // kanonisch ueberlagern. ADR-005, Regel 2: die Projektion ist kanonisch fuer
    // Existenz und Geometrie, aber sie traegt Wand-Material, Fenster und den
    // Podest-Typ nicht — die kommen aus dem eigenen Stand derselben Datei
    // zurueck. Ohne das zerstoerte der Import Daten, die im File standen.
    const merged = mergeOwnVenueFields(r, { walls: base.walls, stageElements: base.stageElements });
    handleLoadProject({
      ...base,
      persons: merged.persons, walls: merged.walls, stageElements: merged.stageElements,
      floorPlan: merged.floorPlan ?? undefined,
    });
    // Fremde Domaenen verlustfrei fuer die naechste Ausgabe merken.
    preservedDomainsRef.current = {
      cameras: avplan.domains.cameras,
      cabling: avplan.domains.cabling,
      unknownDomains: pickUnknownDomains(avplan),
    };
    preservedVenueRef.current = r.venueForeign;
    preservedPersonsRef.current = r.personForeign;
    // Read-only Kameras zum Einsehen im 2D-Plan.
    setForeignCameras(foreignCamerasFrom(avplan.domains.cameras));
  }, [host, handleLoadProject, customFixtures, fixtures, trusses, scenes, walls,
      stageElements, shapes, ceilings, persons, floorPlan, planName, t]);

  const handleImportVenue = useCallback(async () => {
    const res = await host.openProjectFile();
    if (!res) return;
    let ex;
    try {
      ex = parseVenueExchange(res.text, t);
    } catch (e) {
      window.alert(format(t('import.venueFailed', 'Importing the venue file failed: {reason}'), { reason: e instanceof Error ? e.message : String(e) }));
      return;
    }
    // ADR-005, Regel 2 — auch hier ist die Projektion kanonisch fuer Existenz
    // und Geometrie, traegt aber Wand-Material, Fenster und Podest-Typ nicht.
    // Beschreibt die Datei denselben Raum (gleiche Ids), bleiben sie erhalten.
    const r = mergeOwnVenueFields(fromVenueExchange(ex), { walls, stageElements });
    preservedVenueRef.current = r.venueForeign;
    preservedPersonsRef.current = r.personForeign;
    pushHistory(); // undoable
    setPersons(r.persons);
    setWalls(r.walls);
    setStageElements(r.stageElements);
    ladeHallenplan(r.floorPlan);
  }, [host, pushHistory, walls, stageElements, ladeHallenplan, t]);

  // ── New / empty project ──
  // Clears the scene (keeping the user's custom-fixture library) so you can
  // start fresh. Confirms first when there's unsaved content on the canvas.
  const handleNew = useCallback(() => {
    const hasContent = fixtures.length || persons.length || stageElements.length
      || trusses.length || walls.length || ceilings.length || shapes.length || !!floorPlan;
    if (hasContent && !window.confirm(t('app.newConfirm', 'Start a new project? Unsaved changes to the current project will be lost.'))) return;
    const now = new Date().toISOString();
    handleLoadProject({
      meta: { name: t('app.newProject', 'New project'), author: '', version: '1.0', createdAt: now, updatedAt: now },
      fixtures: [], shapes: [], persons: [], stageElements: [],
      customFixtures, fixtureGroups: [], trusses: [], walls: [], ceilings: [],
      scenes: [], cameras: [], layers: DEFAULT_LAYERS, floor: DEFAULT_FLOOR, floorPlan: undefined,
    });
  }, [fixtures, persons, stageElements, trusses, walls, ceilings, shapes, floorPlan, customFixtures, handleLoadProject, t]);

  useEffect(() => {
    const onNewKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        handleNew();
      }
    };
    window.addEventListener('keydown', onNewKey);
    return () => window.removeEventListener('keydown', onNewKey);
  }, [handleNew]);

  const handleDeleteProject = useCallback((id: string) => {
    deleteProjectFromStorage(id);
  }, []);

  // ── Floor plan (JPG / PNG / PDF building plans) ──
  const handleUploadFloorPlan = useCallback((file: File) => {
    const ladung = ladungRef.current;
    loadFloorPlanFile(file)
      .then((loaded) => {
        if (ladung !== ladungRef.current) return;
        pdfDocRef.current = loaded.pdf ?? null;
        const widthMeters = 20;
        const heightMeters = (loaded.naturalHeight / loaded.naturalWidth) * widthMeters;
        setFloorPlan({
          image: loaded.image,
          src: loaded.src,
          name: file.name,
          widthMeters,
          heightMeters,
          naturalWidth: loaded.naturalWidth,
          naturalHeight: loaded.naturalHeight,
          offsetX: 0,
          offsetY: 0,
          opacity: 0.7,
          locked: false,
          kind: loaded.kind,
          pageCount: loaded.pageCount,
          pageIndex: loaded.pageIndex,
        });
        setPlanMode('none');
      })
      .catch((err) => {
        window.alert(`${t('app.floorPlanFailed', 'Could not load the floor plan:')}\n${planFehlerText(err, t)}`);
      });
  }, [t]);

  // Drag & Drop auf den Plan: Dateien, die kein Grundriss sein koennen,
  // werden genannt statt still verworfen — sonst sieht es aus, als habe die
  // Ablage nicht funktioniert.
  const handleUnsuitableFloorPlanFiles = useCallback((files: File[]) => {
    const names = files.map((f) => f.name).join(', ');
    window.alert(format(
      t('app.floorPlanDropUnsuitable', 'Cannot use {names} as a floor plan. Drop an image (JPG, PNG, WebP, GIF, BMP, AVIF) or a PDF.'),
      { names: names || '?' },
    ));
  }, [t]);

  const handleUpdateFloorPlan = useCallback((updates: Partial<FloorPlan>) => {
    setFloorPlan((prev) => (prev ? { ...prev, ...updates } : prev));
  }, []);

  const handleRemoveFloorPlan = useCallback(() => {
    pdfDocRef.current = null;
    setFloorPlan(null);
    setPlanMode('none');
    setPendingCalibration(null);
  }, []);

  // Switch the visible page of a multi-page PDF, keeping scale & position.
  const handleSetFloorPlanPage = useCallback((pageIndex: number) => {
    const pdf = pdfDocRef.current;
    if (!pdf) return;
    const ladung = ladungRef.current;
    renderPdfPage(pdf, pageIndex)
      .then((rendered) => {
        if (ladung !== ladungRef.current) return;
        setFloorPlan((prev) => prev && {
          ...prev,
          image: rendered.image,
          src: rendered.src,
          naturalWidth: rendered.naturalWidth,
          naturalHeight: rendered.naturalHeight,
          heightMeters: (rendered.naturalHeight / rendered.naturalWidth) * prev.widthMeters,
          pageIndex,
        });
      })
      .catch(() => {});
  }, []);

  // Set the plan width directly; height follows the bitmap aspect ratio.
  const handleSetFloorPlanWidth = useCallback((widthMeters: number) => {
    if (!(widthMeters > 0)) return;
    setFloorPlan((prev) => prev && {
      ...prev,
      widthMeters: Math.round(widthMeters * 100) / 100,
      heightMeters: Math.round((prev.naturalHeight / prev.naturalWidth) * widthMeters * 100) / 100,
    });
  }, []);

  // Called by the canvas after the user drags a reference segment in
  // calibrate mode. We remember the measured length + an anchor point and let
  // the user type the real-world distance.
  const handleCalibrateSegment = useCallback((x1: number, y1: number, x2: number, y2: number) => {
    const meters = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
    if (meters < 0.05) return;
    setPendingCalibration({ meters, pivotX: x1, pivotY: y1 });
    setPlanMode('none');
  }, []);

  // Apply a calibration: scale the plan so the measured segment equals the
  // entered real length, anchored at the segment's start so it stays put.
  const handleApplyScale = useCallback((realMeters: number) => {
    const pending = pendingCalibration;
    if (pending && realMeters > 0) {
      const s = realMeters / pending.meters;
      setFloorPlan((prev) => prev && {
        ...prev,
        widthMeters: Math.round(prev.widthMeters * s * 100) / 100,
        heightMeters: Math.round(prev.heightMeters * s * 100) / 100,
        offsetX: Math.round((pending.pivotX + (prev.offsetX - pending.pivotX) * s) * 100) / 100,
        offsetY: Math.round((pending.pivotY + (prev.offsetY - pending.pivotY) * s) * 100) / 100,
      });
    }
    setPendingCalibration(null);
  }, [pendingCalibration]);

  // ── Patch & numbering (instrument schedule) ──
  const handleAutoNumber = useCallback(() => {
    pushHistory();
    setFixtures((prev) => autoPatch(prev, { startUniverse: 1, startAddress: 1, number: true, patch: false }));
  }, [pushHistory]);

  const handleAutoPatch = useCallback(() => {
    pushHistory();
    setFixtures((prev) => autoPatch(prev, { startUniverse: 1, startAddress: 1, number: false, patch: true }));
  }, [pushHistory]);

  const patchConflicts = React.useMemo(() => findPatchConflicts(fixtures), [fixtures]);

  // ── Copy / paste / duplicate / nudge ──
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const cloneFixtures = useCallback((src: PlacedFixture[]): PlacedFixture[] =>
    src.map((f) => ({
      ...f, id: uid('pf'),
      x: round1(f.x + 0.5), y: round1(f.y + 0.5), aimX: round1(f.aimX + 0.5), aimY: round1(f.aimY + 0.5),
      channel: undefined, unitNumber: undefined, universe: undefined, dmxAddress: undefined,
    })), []);

  const handleCopy = useCallback(() => {
    const sel = fixtures.filter((f) => selectedIds.has(f.id));
    if (sel.length) clipboardRef.current = sel;
  }, [fixtures, selectedIds]);

  const handlePaste = useCallback(() => {
    if (!clipboardRef.current.length) return;
    pushHistory();
    const pasted = cloneFixtures(clipboardRef.current);
    setFixtures((prev) => [...prev, ...pasted]);
    setSelectedIds(new Set(pasted.map((f) => f.id)));
  }, [cloneFixtures, pushHistory]);

  const handleDuplicate = useCallback(() => {
    const sel = fixtures.filter((f) => selectedIds.has(f.id));
    if (!sel.length) return;
    pushHistory();
    const dup = cloneFixtures(sel);
    setFixtures((prev) => [...prev, ...dup]);
    setSelectedIds(new Set(dup.map((f) => f.id)));
  }, [fixtures, selectedIds, cloneFixtures, pushHistory]);

  const handleNudge = useCallback((dx: number, dy: number) => {
    pushHistoryThrottled();
    setFixtures((prev) => prev.map((f) => (selectedIds.has(f.id)
      ? { ...f, x: round1(f.x + dx), y: round1(f.y + dy), aimX: round1(f.aimX + dx), aimY: round1(f.aimY + dy) } : f)));
    setPersons((prev) => prev.map((p) => (selectedIds.has(p.id) ? { ...p, x: round1(p.x + dx), y: round1(p.y + dy) } : p)));
    setStageElements((prev) => prev.map((s) => (selectedIds.has(s.id) ? { ...s, x: round1(s.x + dx), y: round1(s.y + dy) } : s)));
    setTrusses((prev) => prev.map((t) => (selectedIds.has(t.id)
      ? { ...t, x1: round1(t.x1 + dx), y1: round1(t.y1 + dy), x2: round1(t.x2 + dx), y2: round1(t.y2 + dy) } : t)));
    setWalls((prev) => prev.map((w) => (selectedIds.has(w.id)
      ? { ...w, x1: round1(w.x1 + dx), y1: round1(w.y1 + dy), x2: round1(w.x2 + dx), y2: round1(w.y2 + dy) } : w)));
  }, [selectedIds, pushHistoryThrottled]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); setProjectDialogMode('save'); }
      else if (mod && (e.key === 'c' || e.key === 'C')) { handleCopy(); }
      else if (mod && (e.key === 'v' || e.key === 'V')) { e.preventDefault(); handlePaste(); }
      else if (mod && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); handleDuplicate(); }
      else if (viewMode === '2d' && selectedIds.size > 0 && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : (snapStep || 0.1);
        if (e.key === 'ArrowUp') handleNudge(0, -step);
        else if (e.key === 'ArrowDown') handleNudge(0, step);
        else if (e.key === 'ArrowLeft') handleNudge(-step, 0);
        else if (e.key === 'ArrowRight') handleNudge(step, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleCopy, handlePaste, handleDuplicate, handleNudge, selectedIds, snapStep, viewMode]);

  // Bilder aus 3D und Render fragen erst nach der Groesse (#173).
  const [imageExport, setImageExport] = useState<{ format: 'png' | 'jpg'; view: ViewSize } | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | undefined>();
  // Abbrechen gilt auch waehrend des Renderns: danach geht kein Speicherdialog mehr auf.
  const imageAbort = useRef<AbortController | null>(null);
  const closeImageExport = useCallback(() => {
    imageAbort.current?.abort();
    imageAbort.current = null;
    setImageBusy(false);
    setImageExport(null);
  }, []);

  const handleExport = useCallback(async (format: 'png' | 'jpg' | 'pdf' = 'png') => {
    if (viewMode === '3d' && format !== 'pdf') {
      const view = scene3DRef.current?.imageLimits();
      if (view) { setImageError(undefined); setImageExport({ format, view }); }
      return;
    }
    const projName = projectMeta?.name || planName;
    const viewLabel = viewMode === '3d' ? '3D' : '2D';
    const num = exportCounterRef.current++;
    const base = `${projName} ${viewLabel} ${String(num).padStart(3, '0')}`;

    const srcCanvas = viewMode === '3d'
      ? scene3DRef.current?.getCanvas() ?? null
      : (document.querySelector('.plan-canvas') as HTMLCanvasElement | null);
    if (!srcCanvas) return;

    // When the heat-map is on, composite a matching legend into the export so
    // the colours are readable on the saved image.
    const canvas = showHeatMap ? withLegend(srcCanvas, heatMapScale, heatMapTarget, t) : srcCanvas;

    // Build the file as a Blob, then let the user pick where it goes (with a
    // download fallback when the File System Access API isn't available).
    if (format === 'pdf') {
      const bytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92));
      await host.exportFile(jpegToPdfBlob(bytes, canvas.width, canvas.height), `${base}.pdf`, { 'application/pdf': ['.pdf'] });
    } else {
      const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), mime, 0.92));
      if (blob) {
        const accept: Record<string, string[]> = format === 'jpg' ? { 'image/jpeg': ['.jpg', '.jpeg'] } : { 'image/png': ['.png'] };
        await host.exportFile(blob, `${base}.${format}`, accept);
      }
    }
  }, [viewMode, projectMeta, showHeatMap, heatMapScale, heatMapTarget, host, t, planName]);

  // The 2D plan's current draw scale (backing px per metre), reported by
  // PlanCanvas — used to size an accurate scale bar in the printed plot.
  const planPxPerMeterRef = useRef(40);
  // ─── DER PLAN-DRUCK FRAGT JETZT NACH DEM BLATT (#123) ────────────────
  // Der Menuepunkt oeffnet den Einstellungs-Dialog; gedruckt wird erst nach
  // der Auswahl. Vorher ging beides in einem Klick, und die Seitengroesse
  // war die des Fensters — bei jedem Nutzer eine andere.
  const [plotDialogOffen, setPlotDialogOffen] = useState(false);
  const [plotWahl, setPlotWahl] = useState<PlotExportWahl>({
    papier: 'a3', ausrichtung: 'quer', randMm: 10, titelblock: true,
  });
  const planCanvas = (): HTMLCanvasElement | null =>
    document.querySelector('.plan-canvas') as HTMLCanvasElement | null;

  const handleExportPlot = useCallback(() => {
    if (viewMode !== '2d' || !planCanvas()) { window.alert(t('app.printNeeds2d', 'Printing the light plan: please do this from the 2D plan view.')); return; }
    setPlotDialogOffen(true);
  }, [viewMode, t]);

  const planStamp = useCallback(() => {
    // Stand-Angabe fuer das Blatt (ADR-004). Fuer den PLAN-Ausdruck zaehlen
    // auch Positionen — sie sind darauf zu sehen; eine verschobene Leuchte
    // macht ein anderes Blatt. Der Vergleichswert kommt aus dem juengsten
    // Versions-Schnappschuss, mit derselben Rechnung ueber dessen Inhalt.
    const stand = versionsFor(projectId)[0];
    return stampForStand({
      project: projectTitle(projectMeta, planName),
      current: planContentFingerprint({ fixtures, trusses, walls, persons, stageElements }),
      committed: stand
        ? {
            label: stand.label,
            fingerprint: planContentFingerprint({
              fixtures: stand.doc.fixtures ?? [],
              trusses: stand.doc.trusses ?? [],
              walls: stand.doc.walls ?? [],
              persons: stand.doc.persons ?? [],
              stageElements: stand.doc.stageElements ?? [],
            }),
          }
        : undefined,
      now: new Date(),
    });
  }, [fixtures, trusses, walls, persons, stageElements, projectId, projectMeta, planName]);

  const handleImageExport = useCallback(async (choice: ImageExportChoice) => {
    if (!imageExport) return;
    const type = imageExport.format === 'jpg' ? 'image/jpeg' : 'image/png';
    const stamp = planStamp();
    const project = projectMeta?.name || planName;
    const version = stamp.revision
      ? (stamp.drifted ? format(t('img.changed', '{version} with changes'), { version: stamp.revision }) : stamp.revision)
      : t('img.noVersion', 'no saved version');
    const views = choice.views.map((id) => {
      const i = cameras.findIndex((c) => c.id === id);
      return i < 0
        ? { cam: undefined, name: photoMode ? 'Render' : '3D' }
        : { cam: cameras[i], name: cameras[i].label || `${t('prop.camera', 'Camera')} ${i + 1}` };
    });
    const names = uniqueNames(views.map((v) => v.name));
    const abort = new AbortController();
    imageAbort.current = abort;
    setImageBusy(true);
    setImageError(undefined);
    // Erst „wird gerendert" zeichnen lassen; danach blockiert der Render den Faden.
    await new Promise((res) => setTimeout(res, 30));
    const base = `${project} ${String(exportCounterRef.current).padStart(3, '0')}`;
    const single = views.length === 1;
    try {
      const result = await runImageExport<{ name: string; blob: Blob }>({
        count: views.length,
        signal: abort.signal,
        render: async (i) => {
          const v = views[i];
          let canvas = scene3DRef.current?.renderImage(choice.width, choice.height, v.cam) ?? null;
          if (canvas && showHeatMap) canvas = withLegend(canvas, heatMapScale, heatMapTarget, t);
          if (canvas && choice.title) {
            canvas = withTitleLine(canvas, [project, v.name, new Date(stamp.printedAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }), version].join('  ·  '));
          }
          const blob = canvas && await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.92));
          return blob ? { name: `${names[i]}.${imageExport.format}`, blob } : null;
        },
        pack: async (files) => (single ? files[0].blob : new Blob(
          [zipStore(await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })))) as BlobPart],
          { type: 'application/zip' },
        )),
        save: (file) => {
          exportCounterRef.current += 1;
          return single
            ? host.exportFile(file, `${base} ${names[0]}.${imageExport.format}`, { [type]: [`.${imageExport.format}`] })
            : host.exportFile(file, `${base}.zip`, { 'application/zip': ['.zip'] });
        },
      });
      if (abort.signal.aborted) return;
      if (result === 'failed') setImageError(t('img.failed', 'The graphics card could not render this size. Choose a smaller one.'));
      else setImageExport(null);
    } finally {
      // Nach einem Abbruch kann schon der naechste Export laufen; seinen Zustand laesst dieser in Ruhe.
      if (imageAbort.current === abort) {
        imageAbort.current = null;
        setImageBusy(false);
      }
    }
  }, [imageExport, planStamp, projectMeta, cameras, photoMode, showHeatMap, heatMapScale, heatMapTarget, host, t, language, planName]);

  const handlePlotExportieren = useCallback(async (wahl: PlotExportWahl) => {
    setPlotWahl(wahl);
    setPlotDialogOffen(false);
    const srcCanvas = planCanvas();
    if (!srcCanvas) return;
    const stamp = planStamp();
    // Ohne Titelblock geht die Zeichenflaeche unveraendert aufs Blatt. Das
    // ist kein Sparmodus, sondern der Fall „der Plan kommt in ein fremdes
    // Layout" — ein zweiter Titelblock daneben waere dort falsch.
    const out = wahl.titelblock
      ? composePlot(srcCanvas, planPxPerMeterRef.current, fixtures, {
          projectName: projectTitle(projectMeta, planName), author: projectMeta?.author, stamp,
        }, t)
      : srcCanvas;
    const base = `${projectMeta?.name || planName} Plan ${String(exportCounterRef.current++).padStart(3, '0')}`;
    const bytes = dataUrlToBytes(out.toDataURL('image/jpeg', 0.92));
    const layout = seitenLayout({
      bildBreitePx: out.width, bildHoehePx: out.height,
      papier: wahl.papier, ausrichtung: wahl.ausrichtung, randMm: wahl.randMm,
    });
    await host.exportFile(jpegToPdfBlob(bytes, out.width, out.height, layout), `${base}.pdf`, { 'application/pdf': ['.pdf'] });
  }, [planStamp, fixtures, projectMeta, host, t, planName]);

  // Current project document as a single object (used by version snapshots).
  const buildCurrentDoc = useCallback((): ProjectData => {
    const now = new Date().toISOString();
    const meta: ProjectMeta = projectMeta ?? { name: planName, author: '', version: '1.0', createdAt: now, updatedAt: now };
    return {
      // BEDARF 147 — der Versions-Schnappschuss haelt die Lesart fest. Ohne
      // sie laese ein zurueckgeholter Stand seine Universes anders als der,
      // aus dem er stammt.
      dmxProtocol,
      phaseTemplate,
      meta, fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups,
      trusses, walls, ceilings, scenes, cameras, layers, floor, sun,
      ...(workNotes.length > 0 ? { workNotes } : {}),
      ...(luxSeries.length > 0 ? { luxSeries } : {}),
      floorPlan: floorPlan ? serializeFloorPlan(floorPlan) : undefined,
      // ADR-005 — dritter Bauplatz fuer ein vollstaendiges ProjectData, und
      // der einzige, dem die Felder fehlten. Was hier gebaut wird, geht in den
      // Versions-Schnappschuss; beim Wiederherstellen setzt handleLoadProject
      // die Refs aus GENAU diesen Feldern zurueck. Ohne sie verlor jedes
      // Zurueckholen einer Version die Kamera-, Kabel- und Raum-Daten -- also
      // derselbe Schaden wie beim Geraete-Speichern, nur ueber einen anderen
      // Weg erreichbar.
      ...foreignDomainsField(preservedDomainsRef.current),
      ...(Object.keys(preservedVenueRef.current).length > 0
        ? { venueForeign: preservedVenueRef.current }
        : {}),
      ...(Object.keys(preservedPersonsRef.current).length > 0
        ? { personForeign: preservedPersonsRef.current }
        : {}),
    };
  }, [projectMeta, fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups, trusses, walls, ceilings, scenes, workNotes, luxSeries, dmxProtocol, phaseTemplate, cameras, layers, floor, sun, floorPlan, planName]);

  // ── Project save/load to a real file (the host decides where) ──
  const handleSaveToFile = useCallback(async () => {
    const now = new Date().toISOString();
    const meta: ProjectMeta = projectMeta ?? { name: planName, author: '', version: '1.0', createdAt: now, updatedAt: now };
    const data: ProjectData = {
      meta: { ...meta, updatedAt: now },
      // BEDARF 147 — dito im Dateipfad.
      dmxProtocol,
      phaseTemplate,
      fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups,
      trusses, walls, ceilings, scenes, cameras, layers, floor, sun,
      ...(workNotes.length > 0 ? { workNotes } : {}),
      ...(luxSeries.length > 0 ? { luxSeries } : {}),
      floorPlan: floorPlan ? serializeFloorPlan(floorPlan) : undefined,
      // ADR-005 — Fremd-Domaenen gehoeren in die Datei, nicht nur in den Ref.
      ...foreignDomainsField(preservedDomainsRef.current),
      // ADR-005 — dito fuer die Raum-Masse. Nur schreiben, wenn welche da
      // sind: ein leeres Feld waere die Behauptung, es habe welche gegeben.
      ...(Object.keys(preservedVenueRef.current).length > 0
        ? { venueForeign: preservedVenueRef.current }
        : {}),
      ...(Object.keys(preservedPersonsRef.current).length > 0
        ? { personForeign: preservedPersonsRef.current }
        : {}),
    };
    const safe = (meta.name || planName).replace(/[^\w.\-]+/g, '_');
    const saved = await host.saveProjectFile(JSON.stringify(data, null, 2), `${safe}.lightplan.json`);
    // Hat der Hauptprozess die Nummer aus `.lzm-projekt.json` in die Datei geschrieben, traegt sie auch der Plan.
    if (saved && saved.projectNumber && !meta.projectNumber?.trim()) setProjectMeta({ ...meta, projectNumber: saved.projectNumber });
  }, [projectMeta, fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups, trusses, walls, ceilings, scenes, workNotes, luxSeries, dmxProtocol, phaseTemplate, cameras, layers, floor, sun, floorPlan, host, planName]);

  const handleLoadFromFile = useCallback(async () => {
    const res = await host.openProjectFile();
    if (!res) return;
    try {
      const raw = JSON.parse(res.text);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(t('app.badProject', 'Not a valid project file.'));
      // Nur EIGENE Schluessel: `'constructor' in raw` ist fuer jedes Objekt
      // wahr (Prototypkette) — damit scheiterte jede Projektdatei.
      if (Object.prototype.hasOwnProperty.call(raw, '__proto__') || Object.prototype.hasOwnProperty.call(raw, 'constructor')) throw new Error(t('app.badProjectKeys', 'Not a valid project file (keys that are not allowed).'));
      if (!Array.isArray(raw.fixtures)) throw new Error(t('app.badProjectFixtures', 'Not a valid project file (fixtures missing).'));
      if (!raw.meta || typeof raw.meta.name !== 'string') throw new Error(t('app.badProjectMeta', 'Not a valid project file (meta missing).'));
      const data = raw as ProjectData;
      handleLoadProject(data);
    } catch (err) {
      window.alert(`${t('app.openFailed', 'Could not load the project file:')}\n${err instanceof Error ? err.message : err}`);
    }
  }, [handleLoadProject, host, t]);

  const handleAddShape = useCallback((shape: Shape) => { pushHistory(); setShapes((prev) => [...prev, shape]); }, [pushHistory]);
  const handleMoveShape = useCallback((id: string, dx: number, dy: number) => {
    pushHistoryThrottled();
    setShapes((prev) => prev.map((s) => (s.id === id
      ? { ...s, points: s.points.map((p) => ({ x: Math.round((p.x + dx) * 10) / 10, y: Math.round((p.y + dy) * 10) / 10 })) }
      : s)));
  }, [pushHistoryThrottled]);
  // Hinzufuegen ODER ersetzen (gleiche Id): der Upload-Dialog traegt den
  // Datenblatt-Link am vorhandenen Profil nach.
  const handleAddCustomFixture = useCallback((f: Fixture) => {
    setCustomFixtures((prev) => (prev.some((x) => x.id === f.id) ? prev.map((x) => (x.id === f.id ? f : x)) : [...prev, f]));
  }, []);

  // Geraetebibliothek: die eigenen Profile melden (Reihenfolge zaehlt — erst
  // die Profile, dann die Anmeldung, damit der Start-Upload sie schon kennt),
  // und das Token dort ablegen, wo der Host es haben will.
  useEffect(() => {
    useDeviceLibrary.getState().setLocalFixtures(customFixtures);
  }, [customFixtures]);
  useEffect(() => {
    void useDeviceLibrary.getState().init(host.deviceLibraryToken);
  }, [host]);

  // ── Scenes / Looks ──
  const applyLooks = useCallback((looks: Record<string, SceneFixtureState>) => {
    setFixtures((prev) => prev.map((f) => (looks[f.id] ? { ...f, ...looks[f.id] } : f)));
  }, []);

  const handleSaveScene = useCallback(() => {
    const states: Record<string, SceneFixtureState> = {};
    for (const f of fixtures) states[f.id] = captureLook(f);
    setScenes((prev) => {
      const scene: Scene = { id: uid('scene'), name: format(t('app.newScene', 'Scene {n}'), { n: prev.length + 1 }), states };
      setActiveSceneId(scene.id);
      return [...prev, scene];
    });
    preSceneRef.current = null;
  }, [fixtures, t]);

  // Switch a scene on (apply its look) or, if it is already active, off again
  // (restore the look from just before it was switched on).
  const handleToggleScene = useCallback((id: string) => {
    if (activeSceneId === id) {
      pushHistory();
      if (preSceneRef.current) applyLooks(preSceneRef.current);
      preSceneRef.current = null;
      setActiveSceneId(null);
      return;
    }
    const scene = scenes.find((s) => s.id === id);
    if (!scene) return;
    pushHistory();
    const pre: Record<string, SceneFixtureState> = {};
    for (const f of fixtures) pre[f.id] = captureLook(f);
    preSceneRef.current = pre;
    applyLooks(scene.states);
    setActiveSceneId(id);
  }, [activeSceneId, scenes, fixtures, applyLooks, pushHistory]);

  const handleUpdateScene = useCallback((id: string) => {
    const states: Record<string, SceneFixtureState> = {};
    for (const f of fixtures) states[f.id] = captureLook(f);
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, states } : s)));
    setActiveSceneId(id);
    preSceneRef.current = null;
  }, [fixtures]);

  // ── DMX-Eingang ──
  // Das Live-Bild ist eine Ableitung: gezeichnet wird `shownFixtures`,
  // gespeichert bleibt `fixtures`, bis jemand ausdruecklich uebernimmt.
  const dmxRunning = useDmxLive((s) => s.running);
  const dmxUniverses = useDmxLive((s) => s.universes);
  const setDmxPlanUniverses = useDmxLive((s) => s.setPlanUniverses);
  const live = React.useMemo(
    () => (dmxRunning ? applyLive(fixtures, dmxUniverses) : null),
    [dmxRunning, fixtures, dmxUniverses],
  );
  const shownFixtures = live?.fixtures ?? fixtures;
  const planUniverseKey = [...new Set(fixtures.filter((f) => f.dmxAddress != null).map((f) => f.universe ?? 1))]
    .sort((a, b) => a - b).join(',');
  const planUniverses = React.useMemo(
    () => (planUniverseKey ? planUniverseKey.split(',').map(Number) : []),
    [planUniverseKey],
  );
  useEffect(() => { setDmxPlanUniverses(planUniverses); }, [planUniverses, setDmxPlanUniverses]);

  const handleRecordLiveScene = useCallback(() => {
    if (!live) return;
    const states: Record<string, SceneFixtureState> = {};
    for (const f of live.fixtures) states[f.id] = captureLook(f);
    setScenes((prev) => [...prev, { id: uid('scene'), name: `DMX ${prev.length + 1}`, states }]);
  }, [live]);

  const handleApplyLiveToPlan = useCallback(() => {
    if (!live) return;
    pushHistory();
    const byId = new Map(live.fixtures.map((f) => [f.id, f]));
    setFixtures((prev) => prev.map((f) => {
      const l = byId.get(f.id);
      if (!l || !live.driven.has(f.id)) return f;
      return { ...f, ...captureLook(l), aimX: l.aimX, aimY: l.aimY };
    }));
  }, [live, pushHistory]);

  const handleRenameScene = useCallback((id: string, name: string) => {
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  }, []);

  const handleDeleteScene = useCallback((id: string) => {
    setScenes((prev) => prev.filter((s) => s.id !== id));
    setActiveSceneId((a) => (a === id ? null : a));
  }, []);

  // BEDARF 132 — verschieben und ein-/ausruecken. Beides geht durch
  // `core/runningOrder.ts`: `moveItem` nimmt die Teil-Stimmungen MIT, und
  // `canParent` entscheidet, ob ein Umhaengen ueberhaupt geht. Hier wird
  // nichts davon nachgebaut — eine zweite Fassung waere die, die den Kreis
  // durchlaesst oder die Kinder stehen laesst.
  const handleMoveScene = useCallback((id: string, direction: 'up' | 'down') => {
    setScenes((prev) => moveItem(prev, id, direction));
  }, []);

  const handleReparentScene = useCallback((id: string, parentId: string | null) => {
    setScenes((prev) => {
      if (!canParent(prev, id, parentId).ok) return prev;
      return prev.map((s) => (s.id === id ? { ...s, parentId: parentId ?? undefined } : s));
    });
  }, []);

  // ── BEDARF 56: das Ist mit einem Griff ──
  //
  // DIE UHR STEHT HIER und nirgends tiefer. `core/actuals.ts` bekommt den
  // Zeitpunkt herein, damit es pruefbar bleibt und auf zwei Rechnern
  // dasselbe tut; genommen wird er an genau dieser Stelle, weil sie die
  // einzige ist, an der es „jetzt" wirklich gibt.
  //
  // Was ein zweiter Druck macht, entscheidet `erfassen` und nicht diese
  // Zeile: es schreibt eine erfasste Tatsache nicht um. `geaendert: false`
  // heisst deshalb, dass der Zustand unangetastet bleibt — und dann wird
  // auch kein Undo-Schritt angelegt, der nichts rueckgaengig zu machen
  // haette.
  const handleCaptureActual = useCallback((id: string, griff: Griff) => {
    const jetzt = new Date().toISOString();
    setScenes((prev) => {
      const szene = prev.find((s) => s.id === id);
      if (!szene) return prev;
      const e = erfassen(szene.actual, griff, jetzt);
      if (!e.geaendert) return prev;
      return prev.map((s) => (s.id === id ? { ...s, actual: e.actual } : s));
    });
  }, []);

  // Die geplante Dauer. `null` LOESCHT das Feld, statt 0 hineinzuschreiben:
  // „nicht geplant" und „null Minuten geplant" sind zwei Auskuenfte, und die
  // Nachbetrachtung rechnet nur mit der zweiten.
  const handleSetPlanned = useCallback((id: string, minuten: number | null) => {
    setScenes((prev) => prev.map((s) => {
      if (s.id !== id) return s;
      if (minuten === null || !Number.isFinite(minuten) || minuten < 0) {
        const { plannedMinutes: _weg, ...rest } = s.timing ?? {};
        return { ...s, timing: Object.keys(rest).length > 0 ? rest : undefined };
      }
      return { ...s, timing: { ...(s.timing ?? {}), plannedMinutes: minuten } };
    }));
  }, []);

  // ── Temporarily mute / un-mute lamps ──
  const handleShowAllFixtures = useCallback(() => {
    if (!fixtures.some((f) => f.hidden)) return;
    pushHistory();
    setFixtures((prev) => prev.map((f) => (f.hidden ? { ...f, hidden: undefined } : f)));
  }, [fixtures, pushHistory]);

  const hiddenCount = fixtures.reduce((n, f) => n + (f.hidden ? 1 : 0), 0);

  // ── Layers (Ebenen) ──
  const toggleLayerVisible = useCallback((k: LayerKey) => setLayers((p) => ({ ...p, [k]: { ...p[k], visible: !p[k].visible } })), []);
  const toggleLayerLocked = useCallback((k: LayerKey) => setLayers((p) => ({ ...p, [k]: { ...p[k], locked: !p[k].locked } })), []);
  const layerCounts: Record<LayerKey, number> = {
    fixtures: fixtures.length, persons: persons.length, trusses: trusses.length,
    stage: stageElements.length, shapes: shapes.length, ceilings: ceilings.length,
    walls: walls.length, floorPlan: floorPlan ? 1 : 0,
  };

  // Top-bar mode switch: 2D plan / 3D / Foto (= 3D + photo relight).
  const handleSetMode = useCallback((m: '2d' | '3d' | 'photo') => {
    if (m === '2d') { setViewMode('2d'); return; }
    setViewMode('3d');
    if (m === 'photo' && !photoMode) togglePhotoMode();
    else if (m === '3d' && photoMode) togglePhotoMode();
  }, [setViewMode, photoMode, togglePhotoMode]);

  // Zeichnen laesst sich der Hallenplan erst mit seinem Bild.
  const planMitBild = floorPlan?.image ? (floorPlan as FloorPlan) : null;

  const activeSceneName = scenes.find((s) => s.id === activeSceneId)?.name ?? null;

  // Publish the live lighting document to the zustand projectStore so a host
  // (Cable-Planner) can read/subscribe to the current plan (e.g. pull fixtures
  // as equipment, or embed it in its own project file).
  useEffect(() => {
    useProjectStore.getState().setDocument({
      fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups,
      trusses, walls, ceilings, scenes, cameras, layers, floor,
      floorPlan: floorPlan ? serializeFloorPlan(floorPlan) : undefined,
    }, projectMeta ?? null);
  }, [fixtures, shapes, persons, stageElements, customFixtures, fixtureGroups, trusses, walls, ceilings, scenes, cameras, layers, floor, floorPlan, projectMeta]);

  const luxLight = useMemo(() => ({ fixtures, walls, ceilings, sun: resolvedSun }), [fixtures, walls, ceilings, resolvedSun]);

  return (
    <div className="app">
      <TopBar
        projectName={projectTitle(projectMeta)}
        viewMode={viewMode}
        photoMode={photoMode}
        showHeatMap={showHeatMap}
        exposure={exposure}
        haze={haze}
        showBeams={showBeams}
        ambience={ambience}
        floor={floor}
        sun={sun}
        sunInfo={sunInfo}
        heatMapScale={heatMapScale}
        heatMapTarget={heatMapTarget}
        snapStep={snapStep}
        showFocusNotes={showFocusNotes}
        onSetMode={handleSetMode}
        onToggleHeatMap={toggleHeatMap}
        onExposureChange={setExposure}
        onHazeChange={setHaze}
        onToggleBeams={toggleBeams}
        onAmbienceChange={setAmbience}
        backdrop={backdrop}
        onBackdropChange={setBackdrop}
        personScan={personScan}
        onTogglePersonScan={togglePersonScan}
        onResetRender={resetRender}
        onFloorChange={setFloor}
        onSunChange={setSun}
        onHeatMapScaleChange={setHeatMapScale}
        onHeatMapTargetChange={setHeatMapTarget}
        onToggleSnap={toggleSnap}
        onToggleFocusNotes={toggleFocusNotes}
        onUploadFloorPlan={handleUploadFloorPlan}
        onOpenSchedule={() => setScheduleOpen(true)}
        onOpenInventory={() => setInventoryOpen(true)}
        onOpenLux={() => setLuxOpen(true)}
        onOpenDmxIn={() => setDmxInOpen(true)}
        onExport={handleExport}
        onExportPlot={handleExportPlot}
        onNew={handleNew}
        onSave={() => setProjectDialogMode('save')}
        onLoad={() => setProjectDialogMode('load')}
        onExportAvplan={handleExportAvplan}
        onImportAvplan={handleImportAvplan}
        onExportVenue={handleExportVenue}
        onImportVenue={handleImportVenue}
        onSaveToFile={handleSaveToFile}
        onLoadFromFile={handleLoadFromFile}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onVersions={() => setVersionOpen(true)}
        onChanges={() => setChangesOpen(true)}
        onAbout={() => setAboutOpen(true)}
        onCheckUpdates={updatesBridge() ? () => setUpdateDialog({}) : undefined}
        onCopy={handleCopy}
        onPaste={handlePaste}
        onDuplicate={handleDuplicate}
      />
      {/* Die Spaltenbreiten stehen hier und nicht im Stilblatt, weil sie sich
          mit dem Zustand aendern. 32 px eingeklappt — dieselbe Zahl wie im
          `cable-planner`, auf dem 8-px-Raster aus ADR-007. */}
      <div
        className={`app-body${schmal ? ' app-body-schmal' : ''}`}
        style={{
          // Schmal: beide Spalten stehen als 32-px-Griff im Raster, das
          // GEOEFFNETE Panel legt sich darueber (`.app-body-schmal` in
          // `App.css`). Sonst bekaeme die Arbeitsflaeche in einem
          // 390-px-Fenster keine Breite mehr — gemessen ragten dort acht
          // Elemente bis 628 px hinaus.
          gridTemplateColumns: schmal
            ? '56px 32px 1fr 32px'
            : `56px ${dockZu ? '32px' : '264px'} 1fr ${inspektorZu ? '32px' : '308px'}`,
        }}
      >
        <ToolRail activeTool={activeTool} onToolChange={handleToolChange} />
        <SeitenPanel
          seite="links"
          titel={t('panel.tools', 'Tools')}
          eingeklappt={dockZu}
          onUmschalten={(zu) => { setDockZu(zu); if (!schmal) merke('lp-dock-zu', zu); }}
        >
        <Dock
          customFixtures={customFixtures}
          fixtureToPlace={fixtureToPlace}
          onAddCustomFixture={handleAddCustomFixture}
          onSelectFixtureToPlace={handleSelectFixtureToPlace}
          layers={layers}
          layerCounts={layerCounts}
          onToggleLayerVisible={toggleLayerVisible}
          onToggleLayerLocked={toggleLayerLocked}
          scenes={scenes}
          activeSceneId={activeSceneId}
          hiddenCount={hiddenCount}
          fixtureCount={fixtures.length}
          onSaveScene={handleSaveScene}
          onToggleScene={handleToggleScene}
          onUpdateScene={handleUpdateScene}
          onRenameScene={handleRenameScene}
          onDeleteScene={handleDeleteScene}
          onShowAll={handleShowAllFixtures}
          onMoveScene={handleMoveScene}
          onReparentScene={handleReparentScene}
          onCaptureActual={handleCaptureActual}
          onSetPlanned={handleSetPlanned}
        />
        </SeitenPanel>
        <div className="canvas-area">
          {viewMode === '2d' ? (
            <PlanCanvas
              foreignCameras={foreignCameras}
              fixtures={shownFixtures}
              shapes={shapes}
              persons={persons}
              stageElements={stageElements}
              trusses={trusses}
              walls={walls}
              ceilings={ceilings}
              sun={resolvedSun}
              floorPlan={planMitBild}
              layers={layers}
              snapStep={snapStep}
              activeTool={activeTool}
              fixtureToPlace={fixtureToPlace}
              selectedIds={selectedIds}
              showHeatMap={showHeatMap}
              heatMapScale={heatMapScale}
              heatMapTarget={heatMapTarget}
              showFocusNotes={showFocusNotes}
              onPlaceFixture={handlePlaceFixture}
              onMoveFixture={handleMoveFixture}
              onSelect={handleSelectWithGroups}
              onSelectMany={handleSelectMany}
              onMoveShape={handleMoveShape}
              onAddShape={handleAddShape}
              onAddPerson={handleAddPerson}
              onAddStageElement={handleAddStageElement}
              onMovePerson={handleMovePerson}
              onMoveStageElement={handleMoveStageElement}
              onUpdateStageElement={handleUpdateStageElement}
              onAddStagePolygon={handleAddStagePolygon}
              cameras={cameras}
              onAddCamera={handleAddCamera}
              luxSeries={luxSeries}
              onAddLuxPoint={handleAddLuxPoint}
              onMoveCamera={handleMoveCamera}
              onMoveCameraAim={handleMoveCameraAim}
              onAddTruss={handleAddTruss}
              onMoveTruss={handleMoveTruss}
              onAddWall={handleAddWall}
              onMoveWall={handleMoveWall}
              onUpdateWall={handleUpdateWall}
              onCursorLux={setCursorLux}
              onToolChange={handleToolChange}
              onDropFixture={handleDropFixture}
              onDropFloorPlanFile={handleUploadFloorPlan}
              onUnsuitableFloorPlanFiles={handleUnsuitableFloorPlanFiles}
              onMoveAim={handleMoveAim}
              planMode={planMode}
              onUpdateFloorPlan={handleUpdateFloorPlan}
              onCalibrateSegment={handleCalibrateSegment}
              onViewChange={(s) => { planPxPerMeterRef.current = s; }}
            />
          ) : (
            <Suspense fallback={<div className="loading-3d">{t('app.loading3d', 'Loading the 3D view…')}</div>}>
              <Scene3D
                ref={scene3DRef}
                backdrop={backdrop}
                personScan={personScan}
                sunSettings={sun}
                fixtures={shownFixtures}
                persons={persons}
                stageElements={stageElements}
                trusses={trusses}
                walls={walls}
                ceilings={ceilings}
                sun={resolvedSun}
                floorPlan={planMitBild}
                layers={layers}
                cameras={cameras}
                selectedIds={selectedIds}
                showHeatMap={showHeatMap}
                heatMapScale={heatMapScale}
                heatMapTarget={heatMapTarget}
                photoMode={photoMode}
                exposure={exposure}
                haze={haze}
                showBeams={showBeams}
                ambience={ambience}
                floor={floor}
                onSelect={handleSelectWithGroups}
                onHoverLux={setCursorLux}
              />
            </Suspense>
          )}
          <CanvasActions
            viewMode={viewMode}
            hasSelection={selectedIds.size > 0}
            multiSelected={selectedIds.size > 1}
            hasArea={lightArea !== null}
            hasWalls={walls.length > 0}
            onAlignX={() => handleAlign('x')}
            onAlignY={() => handleAlign('y')}
            onAlignZ={() => handleAlign('z')}
            onDistributeH={handleDistributeH}
            onDistributeV={handleDistributeV}
            onGroup={handleGroupSelection}
            onUngroup={handleUngroupSelection}
            onRotate={(deg) => handleRotateSelectionAroundPerson(deg)}
            onAutoThreePoint={handleAutoThreePoint}
            onAutoThreePointConfig={() => setShowThreePointDialog(true)}
            onAutoDistribute={() => setAreaLightOpen(true)}
            onGenerateCeiling={handleGenerateCeiling}
          />
          {fixtureToPlace && viewMode === '2d' && (
            <div className="placing-hint">
              {t('app.placePre', 'Click the plan to place')} <strong>{fixtureToPlace.name}</strong> {t('app.placePost', '· ESC to cancel')}
            </div>
          )}
          {activeTool === 'wall' && viewMode === '2d' && (
            <div className="placing-hint">
              <Icon name="wall" size={13} /> <strong>{t('app.wallPath', 'Wall path')}</strong>{t('app.wallPathHint', ': click points one after another · clicking the first point closes the room ·')} <kbd>Shift</kbd> {t('app.wallPathAngle', '= 15° angles · double-click/')}<kbd>ESC</kbd> {t('app.ends', 'ends it')}
            </div>
          )}
          {activeTool === 'stagepoly' && viewMode === '2d' && (
            <div className="placing-hint">
              <Icon name="stage" size={13} /> <strong>{t('app.stagePoly', 'Stage (polygon)')}</strong>{t('app.stagePolyHint', ': click the corners · click the first point or double-click/')}<kbd>Enter</kbd> {t('app.stagePolyClose', 'closes the shape ·')} <kbd>ESC</kbd> {t('app.cancels', 'cancels')}
            </div>
          )}
          {activeTool === 'camera' && viewMode === '2d' && (
            <div className="placing-hint">
              <Icon name="camera" size={13} /> <strong>{t('app.camera', 'Camera')}</strong>{t('app.cameraHint', ': click to place a camera · then set its target & field of view and use „Look through camera"')}
            </div>
          )}
          {activeTool === 'luxpoint' && viewMode === '2d' && (
            <div className="placing-hint">
              <Icon name="heatmap" size={13} /> {t('lux.placeHint', 'Click the spot where you measure · ESC to cancel')}
            </div>
          )}
          {planMode === 'calibrate' && viewMode === '2d' && (
            <div className="placing-hint plan-calibrate-hint">
              <Icon name="ruler" size={13} /> {t('app.calibratePre', 'Drag a line along a')} <strong>{t('app.calibrateKnown', 'known distance')}</strong> {t('app.calibratePost', '(e.g. a wall) · ESC to cancel')}
            </div>
          )}
          {planMode === 'move' && viewMode === '2d' && (
            <div className="placing-hint plan-calibrate-hint">
              <Icon name="pan" size={13} /> {t('app.movePlan', 'Drag the floor plan to align it · ESC to finish')}
            </div>
          )}
          {floorPlan && viewMode === '2d' && (
            <FloorPlanPanel
              // Auch ohne Bild: nur hier laesst sich ein unlesbarer Plan ersetzen oder entfernen.
              floorPlan={floorPlan as FloorPlan}
              planMode={planMode}
              onSetMode={setPlanMode}
              onSetWidth={handleSetFloorPlanWidth}
              onSetPage={handleSetFloorPlanPage}
              onUpdate={handleUpdateFloorPlan}
              onRemove={handleRemoveFloorPlan}
              onDropFile={handleUploadFloorPlan}
              onUnsuitableFiles={handleUnsuitableFloorPlanFiles}
            />
          )}
        </div>
        <SeitenPanel
          seite="rechts"
          titel={t('panel.properties', 'Properties')}
          eingeklappt={inspektorZu}
          onUmschalten={(zu) => { setInspektorZu(zu); if (!schmal) merke('lp-inspektor-zu', zu); }}
        >
        <PropertyPanel
          fixtures={fixtures}
          persons={persons}
          stageElements={stageElements}
          trusses={trusses}
          walls={walls}
          ceilings={ceilings}
          shapes={shapes}
          cameras={cameras}
          sun={resolvedSun}
          selectedIds={selectedIds}
          cursorLux={cursorLux}
          patchConflicts={patchConflicts}
          onUpdateFixture={handleUpdateFixture}
          onUpdatePerson={handleUpdatePerson}
          onUpdateStageElement={handleUpdateStageElement}
          onUpdateTruss={handleUpdateTruss}
          onUpdateWall={handleUpdateWall}
          onUpdateCeiling={handleUpdateCeiling}
          onUpdateCamera={handleUpdateCamera}
          onLookThroughCamera={handleLookThroughCamera}
          onDelete={handleDelete}
          onAutoThreePointForPerson={handleAutoThreePointForPerson}
          onAreaLight={() => setAreaLightOpen(true)}
        />
        </SeitenPanel>
      </div>
      <StatusBar
        viewMode={viewMode}
        photoMode={photoMode}
        cursorLux={cursorLux}
        selectionCount={selectedIds.size}
        snapStep={snapStep}
        haze={haze}
        exposure={exposure}
        activeSceneName={activeSceneName}
        hiddenCount={hiddenCount}
        dmxDriven={live ? live.driven.size : null}
      />
      {showThreePointDialog && (
        <ThreePointDialog
          targetLux={heatMapTarget}
          trusses={trusses}
          onGenerate={handleAutoThreePointConfigured}
          onCancel={() => setShowThreePointDialog(false)}
        />
      )}
      {imageExport && (
        <ImageExportDialog
          view={imageExport.view}
          cameras={cameras}
          busy={imageBusy}
          error={imageError}
          onApply={(c) => { void handleImageExport(c); }}
          onCancel={closeImageExport}
        />
      )}
      {plotDialogOffen && (
        <PlotExportDialog
          bildBreitePx={planCanvas()?.width ?? 1600}
          bildHoehePx={planCanvas()?.height ?? 1000}
          vorgabe={plotWahl}
          onApply={handlePlotExportieren}
          onCancel={() => setPlotDialogOffen(false)}
        />
      )}
      {pendingCalibration && (
        <ScaleDialog
          measuredMeters={pendingCalibration.meters}
          onApply={handleApplyScale}
          onCancel={() => setPendingCalibration(null)}
        />
      )}
      {areaLightOpen && lightArea && (
        <AreaLightDialog
          area={lightArea}
          defaultTargetLux={heatMapTarget}
          trusses={trusses}
          onGenerate={handleAreaLight}
          onCancel={() => setAreaLightOpen(false)}
        />
      )}
      {versionOpen && (
        <VersionDialog
          projectId={projectId}
          projectName={projectMeta?.name ?? ''}
          currentDoc={buildCurrentDoc()}
          // Dieselbe Projekt-Identitaet behalten: eine Version des Projekts
          // wiederherzustellen macht daraus kein anderes Projekt.
          //
          // Und den Grundriss mitgeben: `versionStore.saveVersion` laesst ihn
          // BEWUSST aus dem Schnappschuss weg (das Bitmap wuerde den Speicher
          // sprengen, und Diffs decken das Rig ab, nicht das Planbild).
          // `handleLoadProject` liest ein fehlendes `floorPlan` aber als
          // "keiner vorhanden" und setzt auf null. Beide Entscheidungen sind
          // fuer sich richtig; zusammen loeschten sie bei jedem
          // Wiederherstellen den importierten und kalibrierten Gebaeudeplan.
          // Die Auslassung gehoert hier gefuellt, wo bekannt ist, dass der
          // Schnappschuss schlank ist -- nicht in handleLoadProject, fuer das
          // das Dokument die Wahrheit bleibt.
          onRestore={(doc) => {
            handleLoadProject(
              { ...doc, floorPlan: floorPlan ? serializeFloorPlan(floorPlan) : undefined },
              projectId,
            )
            setVersionOpen(false)
          }}
          onClose={() => setVersionOpen(false)}
        />
      )}
      {changesOpen && (() => {
        const states = [...historyRef.current, stateRef.current];
        const undoSteps = [];
        const schritt = (a: Snapshot, b: Snapshot) => summarizeChange(a, b, t) ?? t('dlg.chg.changed', 'Changed');
        for (let i = states.length - 1; i >= 1; i--) undoSteps.push({ count: states.length - i, label: schritt(states[i - 1], states[i]) });
        const fut = futureRef.current; const redoSteps = []; let prev = stateRef.current;
        for (let i = fut.length - 1, k = 1; i >= 0; i--, k++) { redoSteps.push({ count: k, label: schritt(prev, fut[i]) }); prev = fut[i]; }
        return (
          <ChangesDialog
            log={activityLog}
            undoSteps={undoSteps}
            redoSteps={redoSteps}
            currentDoc={buildCurrentDoc()}
            projectId={projectId}
            projectName={projectMeta?.name ?? ''}
            onJump={(dir, count) => restoreMany(dir, count)}
            onSaveVersion={(lbl) => { try { saveVersion(projectId, lbl, buildCurrentDoc(), t); } catch (e) { window.alert(e instanceof Error ? e.message : String(e)); } }}
            onClose={() => setChangesOpen(false)}
          />
        );
      })()}
      {dmxInOpen && (
        <DmxInputDialog
          fixtures={fixtures}
          live={live}
          planUniverses={planUniverses}
          onRecordScene={handleRecordLiveScene}
          onApplyToPlan={handleApplyLiveToPlan}
          onLocate={(ids) => { setSelectedIds(new Set(ids)); setViewMode('2d'); setDmxInOpen(false); }}
          onClose={() => setDmxInOpen(false)}
        />
      )}
      {luxOpen && (
        <LuxAcceptanceDialog
          series={luxSeries}
          scenes={scenes}
          persons={persons}
          stageElements={stageElements}
          light={luxLight}
          projectName={projectMeta?.name ?? ''}
          initialSeriesId={luxPlaceId}
          onChange={setLuxSeries}
          onPlaceInPlan={(id) => { setLuxPlaceId(id); setLuxOpen(false); setViewMode('2d'); setFixtureToPlace(null); setActiveTool('luxpoint'); }}
          onExport={(blob, name) => { void host.exportFile(blob, name, { 'text/csv': ['.csv'] }); }}
          onClose={closeLux}
        />
      )}
      {scheduleOpen && (
        <ScheduleDialog
          fixtures={fixtures}
          trusses={trusses}
          walls={walls}
          ceilings={ceilings}
          area={lightArea}
          projectName={projectMeta?.name ?? ''}
          projectId={projectId}
          dmxProtocol={dmxProtocol}
          onSetProtocol={setDmxProtocol}
          phaseTemplate={phaseTemplate}
          onSetPhaseTemplate={setPhaseTemplate}
          conflicts={patchConflicts}
          fixtureGroups={fixtureGroups}
          onRenameGroup={handleRenameGroup}
          workNotes={workNotes}
          onAddNote={handleAddNote}
          onToggleNote={handleToggleNote}
          onRemoveNote={handleRemoveNote}
          onAutoNumber={handleAutoNumber}
          onAutoPatch={handleAutoPatch}
          onLocate={(ids) => { if (ids.length) { setSelectedIds(new Set(ids)); setViewMode('2d'); setScheduleOpen(false); } }}
          onUpdateFixture={handleUpdateFixture}
          onClose={() => setScheduleOpen(false)}
        />
      )}
      {/* Vor dem Projektdialog, damit „Projekt speichern" darueber aufgeht. */}
      {updateDialog && (
        <UpdateDialog
          initial={updateDialog.initial}
          onSaveProject={() => setProjectDialogMode('save')}
          onClose={closeUpdateDialog}
        />
      )}
      {projectDialogMode && (
        <ProjectDialog
          mode={projectDialogMode}
          currentMeta={projectMeta}
          onSave={handleSaveProject}
          onLoad={handleLoadProject}
          onDelete={handleDeleteProject}
          onCancel={() => setProjectDialogMode(null)}
          onSaveToFile={handleSaveToFile}
          onLoadFromFile={handleLoadFromFile}
        />
      )}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {/* Der fixierte „Lager"-Knopf unten links ist mit #124 weg — er lag mit
          `zIndex: 150` ueber allem. Das Lager oeffnet jetzt ueber
          Werkzeuge > Lager/Bestand. */}
      {inventoryOpen && <InventoryDialog onClose={() => setInventoryOpen(false)} />}
    </div>
  );
};

export default App;
