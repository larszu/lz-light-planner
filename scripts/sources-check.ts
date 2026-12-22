// ───────────────────────────────────────────────────────────────────────────
// Die Pruefskripte lesen Quelltext je Bereich — und finden ihn auch, wenn er
// umzieht (Bauplan G0.1).
//
// WARUM. `App.tsx`, `ScheduleDialog.tsx`, `App.css` und andere grosse Dateien
// werden geteilt. Ein Skript, das eine davon beim Pfad nennt, wird dabei im
// guten Fall rot. Im schlechten bleibt es gruen und liest nur noch den Rest.
//
// WAS GEPRUEFT WIRD
//   1. Kein Skript nennt eine Datei unter `src/`, ausser in einem Import. Wer
//      Quelltext liest, geht durch `scripts/lib/sources.mjs`.
//   2. Jede Quelldatei gehoert zu einem Bereich, und kein Bereich ist leer.
//   3. Importe zeigen auf Einstiegsdateien, die es gibt, und jeder Lauf mit
//      Importen aus `src/` kommt mit endungslosen Weiterleitungen zurecht.
//   4. Null Dateien ist ein Fehler, kein leerer Text.
//   5. Die Gegenprobe je Skript. In einer Kopie des Repos zieht JEDE Datei um:
//      ihr Inhalt steht danach in einer neuen Datei desselben Bereichs, am
//      alten Ort bleibt eine Weiterleitung. Alle Skripte muessen dort gruen
//      sein. Dann bekommt die neue Datei je einen Verstoss, und das Skript
//      muss ihn melden.
//
// WAS NICHT GEPRUEFT WIRD: ob eine herausgeloeste Stelle im RICHTIGEN Bereich
// landet. Wer ein Stueck Zeichenflaeche nach `src/core/` legt, nimmt es aus der
// Pruefung der Zeichenflaeche heraus; dann faellt nur auf, was dort fehlt.
//
// Lauf: `npm run sources:check`, einzeln `npm run sources:check -- stamp-check`
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { BEREICHE, SRC, ausschnitt, bereichVon, ohneKommentare, quellen, quellpfade, stilrumpf } from './lib/sources.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const nur = process.argv[2];

// ── 1. Kein fester Pfad ins src/ ───────────────────────────────────────────

const skripte = readdirSync(join(REPO, 'scripts'), { recursive: true, encoding: 'utf8' })
  .map((n) => n.replaceAll('\\', '/'))
  .filter((n) => /\.(?:ts|mjs)$/.test(n))
  .sort();
const dateinamen = new Set(quellpfade().map((p: string) => basename(p)));

/**
 * Nennt die Zeichenkette einen Ort unter `src/`? Saetze mit Leerzeichen sind
 * Meldungen, und `/index.ts` allein ist die Endung, die der Haken ergaenzt.
 */
const istQuellpfad = (s: string): boolean =>
  !/\s/.test(s) && s !== '/index.ts' && (/^(?:\.{0,2}\/)*src(?:\/|$)/.test(s) || dateinamen.has(s.split('/').pop()!));

const lese = (name: string, text: string): { pfade: string[]; importe: string[]; lokal: string[] } => {
  const baum = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const raus = { pfade: [] as string[], importe: [] as string[], lokal: [] as string[] };
  const besuche = (n: ts.Node): void => {
    const vater = n.parent as ts.Node | undefined;
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateTail(n) || ts.isTemplateMiddle(n)) {
      const alsImport = vater && (
        ts.isImportDeclaration(vater) || ts.isExportDeclaration(vater)
        || (ts.isCallExpression(vater) && /^import(?:\.meta\.resolve)?$/.test(vater.expression.getText(baum))));
      if (alsImport) (/^(?:\.\.\/)+src\//.test(n.text) ? raus.importe : raus.lokal).push(n.text);
      else if (istQuellpfad(n.text)) {
        raus.pfade.push(`scripts/${name}:${baum.getLineAndCharacterOfPosition(n.getStart(baum)).line + 1}  ${n.text}`);
      }
    }
    n.forEachChild(besuche);
  };
  besuche(baum);
  return raus;
};

// Das Muster muss die Schreibweisen finden, die es im Bestand gab.
for (const alt of [
  "readFileSync(new URL('../src/App.tsx', import.meta.url))", "lies('src/App.css')", 'lies(`../src/${x}`)',
  "join(WURZEL, 'src/components/PlanCanvas.tsx')", "join(ROOT, 'src')", "join(SRC, 'i18n/de.ts')", "f.endsWith('App.tsx')",
]) assert.equal(lese('probe.ts', alt).pfade.length, 1, `die Pfad-Regel uebersieht: ${alt}`);
for (const recht of [
  "import { a } from '../src/core/patch.ts';", "await import('../src/i18n/de.ts')", "import.meta.resolve('../src/core/gdtf.ts')",
  "quelltext('app')", "fehler('siehe src/App.tsx, dort')",
]) assert.equal(lese('probe.ts', recht).pfade.length, 0, `die Pfad-Regel meldet zu Unrecht: ${recht}`);

const gelesen = new Map(skripte.map((s) => [s, lese(s, readFileSync(join(REPO, 'scripts', s), 'utf8'))]));
const festePfade = [...gelesen]
  .filter(([s]) => s !== 'lib/sources.mjs' && s !== 'sources-check.ts')
  .flatMap(([, g]) => g.pfade);
assert.deepEqual(festePfade, [],
  'Feste Pfade nach src/. Quelltext je Bereich holen: quelltext(\'listen\') aus scripts/lib/sources.mjs');
console.log(`✓ ${skripte.length} Skripte, kein fester Pfad nach src/`);

// ── 2. Jede Quelldatei gehoert zu einem Bereich ────────────────────────────

assert.deepEqual(quellpfade().filter((p: string) => !bereichVon(p)), [],
  'Diese Dateien liest keine Pruefung, die nach einem Bereich fragt. In scripts/lib/sources.mjs dem Bereich '
  + 'zuordnen, aus dem ihr Inhalt stammt (oder `bedienung`, wenn er neu ist)');
for (const [name, b] of Object.entries(BEREICHE)) if (b.pfade) quellen(name);

// Wo der Umbau hinlegt, was er teilt (Bauplan, Abschnitt 1).
for (const [pfad, bereich] of [
  ['src/document/useProjectFile.ts', 'app'], ['src/model/fixture.ts', 'datenmodell'],
  ['src/schedule/LabelsTab.tsx', 'listen'], ['src/objects/truss/Properties.tsx', 'eigenschaften'],
  ['src/plan2d/drawPlan.ts', 'zeichenflaeche'], ['src/plan2d/tools/select.ts', 'zeichenflaeche'],
  ['src/objects/truss/plan2d.ts', 'planobjekte'], ['src/objects/truss/tools.ts', 'planobjekte'],
  ['src/view3d/scene.ts', 'szene3d'], ['src/objects/truss/view3d.ts', 'szene3d'], ['src/objects/registry.ts', 'objektregister'],
  ['src/objects/truss/sonst.ts', undefined],
  ['src/i18n/de/listen.ts', 'woerterbuch'], ['src/styles/listen.css', 'stile'],
  ['src/components/TopBar/Rechts.tsx', 'kopfzeile'], ['src/core/actuals/anker.ts', 'istzeiten'],
  ['src/core/neu.ts', 'rechenkern'], ['src/components/Neu.tsx', undefined], ['src/neu/x.ts', undefined],
]) assert.equal(bereichVon(pfad), bereich, `${pfad} gehoert zum falschen Bereich`);
console.log(`✓ ${quellpfade().length} Quelldateien in ${Object.keys(BEREICHE).length} Bereichen, keine ohne`);

// ── 3. Importe ─────────────────────────────────────────────────────────────

const fehlend = [...gelesen].flatMap(([s, g]) => g.importe
  .map((i) => posix.join('scripts', posix.dirname(s), i))
  .filter((z) => ![z, `${z}.ts`, `${z}.tsx`].some((p) => existsSync(join(REPO, p))))
  .map((z) => `scripts/${s} importiert ${z}`));
assert.deepEqual(fehlend, [],
  'Eine Einstiegsdatei fehlt. Wer ein Modul teilt, laesst sie als Weiterleitung stehen (`export * from …`)');

const laeufe: Record<string, string> = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).scripts;
const nutztQuelle = (s: string, gesehen = new Set<string>()): boolean => {
  if (gesehen.has(s) || !gelesen.has(s)) return false;
  gesehen.add(s);
  const g = gelesen.get(s)!;
  return g.importe.length > 0 || g.lokal.some((l) => nutztQuelle(posix.join(posix.dirname(s), l), gesehen));
};
const ohneHaken = Object.entries(laeufe).flatMap(([name, befehl]) => befehl.split('&&')
  .filter((b) => nutztQuelle(/scripts\/(\S+\.(?:ts|mjs))\s*$/.exec(b.trim())?.[1] ?? '') && !b.includes('register-ts-ext.mjs'))
  .map(() => name));
assert.deepEqual(ohneHaken, [],
  'Diese Laeufe importieren aus src/ ohne `--import ./scripts/register-ts-ext.mjs`. Sie brechen, sobald das Modul '
  + 'zur Weiterleitung mit endungslosen Importen wird');
console.log('✓ Importe zeigen auf vorhandene Einstiegsdateien, alle Laeufe loesen Weiterleitungen auf');

// ── 4. Nichts gefunden ist ein Fehler ──────────────────────────────────────

Object.assign(BEREICHE, { probeLeer: { geplant: ['src/gibt-es-nicht/'] }, probeWeg: { pfade: ['src/gibt-es-nicht.ts'] } });
assert.throws(() => quellen('probeLeer'), /ist leer/);
assert.throws(() => quellen('probeWeg'), /trifft keine Datei/);
assert.throws(() => quellen('app', 'probeLeer'), /ist leer/, 'ein leerer Bereich neben einem vollen faellt nicht auf');
assert.throws(() => quellen('gibtEsNicht'), /gibt es nicht/);
assert.throws(() => quellen(), /kein Bereich/);
assert.throws(() => ausschnitt('steht nirgends', 'app'), /steht nicht im Bereich/);
assert.throws(() => stilrumpf('.steht-nirgends'), /fehlt in den Stilblaettern/);
assert.equal(ohneKommentare("a('image/*'); b(); /* weg */ c(); // bleibt\n  // weg\nd('*/');"), "a('image/*'); b();  c(); // bleibt\n\nd('*/');",
  'die Kommentare fressen Code');
console.log('✓ Leerer Bereich, fehlende Datei, unbekannter Name und fehlende Marke brechen ab');

// ── 5. Die Gegenprobe je Skript ────────────────────────────────────────────

/** Skript, Datei, was dort steht (null: anhaengen), was daraus wird, was das Skript melden muss. */
type Probe = [skript: string, datei: string, alt: string | null, neu: string, meldung: string];
const LISTEN = 'src/components/ScheduleDialog.tsx';
const PLAN = 'src/components/PlanCanvas.tsx';
const KOPF = 'src/components/TopBar.tsx';
const CSS = 'src/App.css';
const PROBEN: Probe[] = [
  ['actuals-check.ts', 'src/components/ScenePanel.tsx', 'naechsterGriff(', 'griff(', 'die Ablaufliste muss'],
  ['actuals-check.ts', 'src/core/actuals.ts', null, 'export const jetzt = () => Date.now();', 'Date.now() im Modul'],
  ['ascii-drift-check.ts', 'src/components/AboutDialog.tsx', null, "export const probe = 'Geraete';", 'AboutDialog/teil.tsx'],
  ['avplan-check.ts', 'src/App.tsx', 'venueForeign: preservedVenueRef.current', 'venueForeign: undefined', 'schreibt venueForeign nicht'],
  ['avplan-kopien-check.ts', 'src/avplan/scene3d/sonne.ts', null, '// geaendert', 'sonne.ts'],
  ['brand-tokens-check.ts', CSS, null, '.probe { color: #D6402E; }', 'Tally-Rot steht 2-mal'],
  ['brand-tokens-check.ts', CSS, null, '.probe { border-radius: 3px; }', 'Rundung/Schatten ohne Token'],
  ['brand-tokens-check.ts', 'src/components/Signet.tsx', "'var(--signal)'", "'red'", 'Der Punkt des Signets'],
  ['brand-tokens-check.ts', KOPF, '<Signet />', '', 'zeigt das Signet nicht'],
  ['brand-tokens-check.ts', 'src/components/ErrorBoundary.tsx', null, 'export const probe = { borderRadius: 3 };', 'ist kein Token'],
  ['brand-tokens-check.ts', 'src/components/ThemaSchalter.tsx', 'setzeThema(', 'nichts(', 'Der Umschalter schaltet nicht'],
  ['brand-tokens-check.ts', 'src/components/CommandPalette.tsx', 'e.metaKey', 'false', 'Palette hoert nicht auf Strg/Cmd'],
  ['canvas-steuerung-check.mjs', PLAN, 'deselectOnClick: true', 'deselectOnClick: false', 'kein `deselectOnClick`'],
  ['console-export-check.ts', LISTEN, 'consoleFileName(projectName, consoleTarget)', "'pult.csv'", 'der Dateiname kommt nicht aus dem Modul'],
  ['console-patch-check.ts', LISTEN, 'return: returnPanel', 'return: null', 'Der Reiter zeigt kein Panel'],
  ['console-patch-check.ts', 'src/core/consolePatch.ts', null, 'export const applyPatch = 1;', 'applyPatch'],
  ['device-library-check.ts', 'src/store/deviceLibraryStore.ts', null, 'console.log(1);', 'keine Log-Zeile'],
  ['device-library-check.ts', 'src/components/DeviceLibraryError.tsx', '/guidelines`', '`', 'guidelines-outdated ohne Link'],
  ['device-library-check.ts', 'src/App.tsx', 'setLocalFixtures(customFixtures)', 'nichts()', 'App meldet die eigenen Profile nicht'],
  ['device-library-check.ts', 'src/types.ts', null, 'export interface Probe { token: string }', 'kein Token-Feld'],
  ['device-library-check.ts', 'src/integration/hostAdapter.ts', 'deviceLibraryToken?:', 'probe?:', 'deviceLibraryToken'],
  ['dmx-live-check.ts', 'src/components/DmxLayoutEditor.tsx', "t('dmx.gdtfDamaged'", "t('dmx.probe'", 'keine verstaendliche Meldung'],
  ['equipment-export-check.ts', LISTEN, null, 'export const probe = (f: any) => f.dmxChannels > 0;', 'schedule/teil.tsx'],
  ['fixture-groups-check.ts', LISTEN, 'g.missing.length > 0', 'false', 'zeigt geloeschte Mitglieder nicht'],
  ['fixture-groups-check.ts', 'src/App.tsx', 'fixtureGroups={fixtureGroups}', '', 'die Gruppen erreichen den Dialog nicht'],
  ['i18n-reachable-check.ts', LISTEN, null, "export const probe = (t: any) => t('probe.fehlt', 'Missing');", 'probe.fehlt'],
  ['i18n-reachable-check.ts', 'src/i18n/de.ts', null, "export const vergessen = {\n  'probe.lose': 'Lose',\n};", 'probe.lose'],
  ['inventory-import-preview-check.ts', 'src/inventory/InventoryDialog.tsx', null, 'window.confirm(1);', 'per window.confirm'],
  ['inventory-import-preview-check.ts', 'src/i18n/de.ts', "'inventory.previewRemoves'", "'inventory.probe'", 'inventory.previewRemoves'],
  ['kerntexte-check.ts', 'src/core/preflight.ts', null, "export const probe = 'Keine Traverse';", 'preflight/teil.ts'],
  ['kopfzeile-check.ts', CSS, null, '.panel-head { border-bottom: 1px solid; }', 'Die Kopflinie ist zurueck'],
  ['kopfzeile-check.ts', KOPF, null, 'export const probe = <Icon name="menu" />;', 'Der Hamburger ist zurueck'],
  ['kopfzeile-check.ts', 'src/components/menuModel.ts', "'menu.about'", "'menu.probe'", 'Das Hilfe-Menue'],
  ['kopfzeile-check.ts', 'src/components/TopMenu.tsx', null, "export const probe = (t: any) => t('menu.new', 'New');", 'tippt Eintraege selbst'],
  ['kopfzeile-check.ts', 'src/components/SettingsDialog.tsx', 'setzeThema(', 'nichts(', 'Der Thema-Schalter ruft'],
  ['kopfzeile-check.ts', 'src/components/SeitenPanel.tsx', 'panel-rail', 'probe', 'keine eingeklappte Leiste'],
  ['kopfzeile-check.ts', 'src/App.tsx', "'32px'", "'20px'", 'nicht 32 px breit'],
  ['label-sheet-check.ts', LISTEN, 'className="label-print-area"', '', 'der Druckbereich ist im Dialog nicht'],
  ['label-sheet-check.ts', CSS, 'visibility: hidden', 'opacity: 1', 'im Druck steht der Dialog mit auf dem Bogen'],
  ['mvr-identity-check.ts', LISTEN, 'gdtfSpecNames(', 'nichts(', 'die Kollisionen werden nicht ermittelt'],
  ['mvr-identity-check.ts', 'src/core/mvrExport.ts', null, 'export const probe = () => Math.random();', 'der Zufalls-UUID-Erzeuger ist zurueck'],
  ['order-access-check.ts', 'src/core/orderAccess.ts', 'canEditColumn(', 'darf(', ''],
  ['pdf-table-check.ts', LISTEN, null, 'exportTable(1);exportTable(1);exportTable(1);exportTable(1);', 'eine Liste hat keinen PDF-Weg'],
  ['pdf-table-check.ts', LISTEN, 'exportTable(', 'schreibe(', 'misst nichts'],
  ['plot-page-check.ts', 'src/utils/pdfExport.ts', 'z(l.seiteBreite)', '595', 'schreibt die MediaBox nicht'],
  ['plot-page-check.ts', 'src/App.tsx', '<PlotExportDialog', '<Probe', 'der Dialog haengt nicht im App-Baum'],
  ['plot-page-check.ts', 'src/components/menuModel.ts', 'onExportPlot', 'probe', 'kein Menuepunkt'],
  ['power-distribution-check.ts', 'src/App.tsx', 'phaseTemplate={phaseTemplate}', '', 'die Vorlage erreicht den Dialog nicht'],
  ['power-distribution-check.ts', 'src/types.ts', 'phaseTemplate?:', 'phaseTemplate:', 'das Feld ist pflichtig'],
  ['power-distribution-check.ts', LISTEN, null, "export const probe = 'sch.perPhase';", 'die alte Beschriftung'],
  ['preflight-check.ts', LISTEN, 'bericht.assumed > 0', 'false', 'die Annahmen bleiben unerwaehnt'],
  ['project-identity-check.ts', 'src/App.tsx', null, 'setProjectId(1);', 'ohne keepId-Fallback'],
  ['project-identity-check.ts', 'src/components/ProjectDialog.tsx', 'onLoad(p.data, p.id)', 'onLoad(p.data)', 'ohne p.id'],
  ['project-identity-check.ts', 'src/utils/versionStore.ts', 'floorPlan: undefined', '', 'versionStore legt den Grundriss'],
  ['quellsprache-check.ts', 'src/components/AboutDialog.tsx', null, "export const probe = (t: any) => t('probe', 'Bitte zuerst eine Leuchte auswählen');", 'AboutDialog/teil.tsx'],
  ['report-engine-check.ts', LISTEN, null, 'const papersPanel = f.fixture.name;', 'schedule/teil.tsx'],
  ['retime-check.ts', 'src/core/retime.ts', null, 'export const jetzt = () => Date.now();', 'eine eigene Uhr'],
  ['rig-cables-check.ts', LISTEN, 'cableTotals(kabelWege)', '[]', 'die Summen fehlen'],
  ['rig-merge-check.ts', 'src/core/rigMerge.ts', null, 'export const perField = 1;', 'es gibt einen feldweisen Weg'],
  ['rig-merge-check.ts', 'src/components/VersionDialog.tsx', 'applyMerge(', 'nichts(', 'nichts wird uebernommen'],
  ['rohe-farben-check.ts', CSS, null, '.probe {\n  color: #123456;\n}', 'styles/teil.css'],
  ['rohe-farben-check.ts', PLAN, null, "export const probe = '#1a1a2e';", 'plan2d/teil.tsx malt wieder'],
  ['running-order-check.ts', 'src/App.tsx', 'moveItem(prev, id, direction)', 'prev', 'in der App nachgebaut'],
  ['running-order-check.ts', 'src/components/ScenePanel.tsx', 'ablauf.gaps.map', 'nichts', 'verschweigt die Luecken'],
  ['running-order-check.ts', 'src/types.ts', 'parentId?: string;', 'parentId: string;', 'parentId'],
  ['shop-order-check.ts', LISTEN, 'bestellung.unmatched > 0', 'false', 'die ungedeckten Zeilen bleiben unerwaehnt'],
  ['slider-groesse-check.mjs', CSS, 'input[type="range"]::-moz-range-thumb', '.probe', 'Der Griff fuer Firefox fehlt'],
  ['slider-groesse-check.mjs', PLAN, null, 'export const probe = <input type="range" style={{ height: 4 }} />;', 'plan2d/teil.tsx'],
  ['spec-source-check.ts', 'src/components/FixtureEditor.tsx', 'initial?.specSource', 'undefined', 'ein bestehender Beleg geht'],
  ['spec-source-check.ts', 'src/components/PropertyPanel.tsx', 'srcMark', 'probe', 'keinen Beleg-Marker'],
  ['stamp-check.ts', LISTEN, 'stampForStand(', 'nichts(', 'bauen keinen Stempel'],
  ['stamp-check.ts', 'src/App.tsx', 'planContentFingerprint(', 'nichts(', 'Der Plan-Druck reicht keinen Stempel'],
  ['stamp-check.ts', 'src/utils/plotExport.ts', 'stampLine(info.stamp, t)', "''", 'zeichnet die Stempelzeile nicht'],
  ['universe-identity-check.ts', 'src/App.tsx', 'onSetProtocol={setDmxProtocol}', '', 'der Umschalter haengt an nichts'],
  ['universe-identity-check.ts', 'src/types.ts', 'dmxProtocol?:', 'dmxProtocol:', 'das Feld ist pflichtig'],
  ['universe-identity-check.ts', LISTEN, null, 'export const probe = r.value > 15;', 'die 15 steht ein zweites Mal'],
  ['version-diff-check.ts', 'src/components/VersionDialog.tsx', 'diff.unnamed.length === 0', 'true', 'VersionDialog:'],
  ['version-diff-check.ts', 'src/components/ChangesDialog.tsx', 'diff!.unnamed.length === 0', 'true', 'ChangesDialog:'],
  ['version-diff-check.ts', 'src/components/DiffView.tsx', 'ALLE_KATEGORIEN.map', '[].map', 'DiffView nimmt die Kategorien'],
  ['work-notes-check.ts', 'src/types.ts', 'workNotes?:', 'probe?:', 'ProjectData traegt die Notizen nicht'],
  ['work-notes-check.ts', LISTEN, 'onToggleNote(', 'nichts(', 'eine Notiz abzuhaken'],
  ['work-notes-check.ts', 'src/App.tsx', '...(workNotes.length > 0 ? { workNotes } : {})', '', '0 von 4 gefunden'],
  ['zoom-grenze-check.mjs', 'src/components/Dock.tsx', null, 'export const probe = <div onWheel={(e) => { e.preventDefault(); }} />;', 'Dock/teil.tsx'],
  ['zoom-grenze-check.mjs', PLAN, "'gesturechange'", "'probe'", '`gesturechange` nicht ab'],
  ['zoom-grenze-check.mjs', CSS, 'touch-action: none', 'touch-action: auto', 'kein `touch-action: none`'],
];

// Jedes Skript, das Quelltext liest, hat eine Gegenprobe — auch das naechste.
const leser = [...gelesen].filter(([s, g]) => s !== 'sources-check.ts' && g.lokal.includes('./lib/sources.mjs')).map(([s]) => s);
assert.deepEqual([...new Set(PROBEN.map((p) => p[0]))].sort(), leser,
  'Die Tabelle PROBEN und die Skripte, die scripts/lib/sources.mjs benutzen, gehen auseinander');

/** Wohin der Inhalt einer Datei in der Probe zieht: an den geplanten Ort oder in den gleichnamigen Ordner. */
const GEPLANT: Record<string, string> = {
  'src/App.tsx': 'src/document/teil.tsx',
  'src/types.ts': 'src/model/index.ts', // und die Weiterleitung nennt den Ordner
  [LISTEN]: 'src/schedule/teil.tsx',
  'src/components/PropertyPanel.tsx': 'src/objects/leuchte/Properties.tsx',
  [PLAN]: 'src/plan2d/teil.tsx',
  'src/utils/fixtureSymbols.ts': 'src/objects/leuchte/plan2d.ts',
  'src/components/Scene3D.tsx': 'src/view3d/teil.tsx',
  [CSS]: 'src/styles/teil.css',
};
const bleibt = (p: string): boolean => ['suitekopien', 'einstieg', 'pruefstaende'].includes(bereichVon(p)!);
const neuerOrt = (p: string): string => (bleibt(p) ? p : GEPLANT[p] ?? p.replace(/(\.[^.]+)$/, '/teil$1'));
const relativ = (von: string, nach: string): string => {
  const r = posix.relative(posix.dirname(von), nach);
  return r.startsWith('.') ? r : `./${r}`;
};

const probeOrdner = mkdtempSync(join(tmpdir(), 'lp-quellen-'));
const aufraeumen = (): void => rmSync(probeOrdner, { recursive: true, force: true });
process.on('exit', aufraeumen);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(1));

for (const n of ['scripts', 'electron', '.github', 'package.json', 'index.html', 'README.md']) cpSync(join(REPO, n), join(probeOrdner, n), { recursive: true });
cpSync(SRC, join(probeOrdner, 'src'), { recursive: true });
symlinkSync(join(REPO, 'node_modules'), join(probeOrdner, 'node_modules'), 'junction');

for (const alt of quellpfade()) {
  const neu = neuerOrt(alt);
  if (neu === alt) continue;
  assert.equal(bereichVon(neu), bereichVon(alt), `${neu} liegt nicht im Bereich von ${alt}`);
  const text = readFileSync(join(SRC, '..', alt), 'utf8');
  mkdirSync(dirname(join(probeOrdner, neu)), { recursive: true });
  writeFileSync(join(probeOrdner, neu), text.replace(/(\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)'(\.[^']+)'/g,
    (_, davor: string, ziel: string) => `${davor}'${relativ(neu, posix.join(posix.dirname(alt), ziel))}'`));
  const ziel = relativ(alt, neu.replace(/(?:\/index)?\.tsx?$/, ''));
  writeFileSync(join(probeOrdner, alt), alt.endsWith('.css')
    ? `@import '${ziel}';\n`
    : `export * from '${ziel}';\n${/^export default|\bas default\b/m.test(text) ? `export { default } from '${ziel}';\n` : ''}`);
}

const befehlVon = (skript: string): string[] => {
  const befehl = Object.values(laeufe).flatMap((b) => b.split('&&')).map((b) => b.trim()).find((b) => b.endsWith(`scripts/${skript}`));
  assert.ok(befehl, `scripts/${skript} steht in keinem Lauf in package.json`);
  return befehl.split(/\s+/).slice(1);
};
const laufe = (skript: string): { code: number | null; aus: string } => {
  const r = spawnSync(process.execPath, befehlVon(skript), { cwd: probeOrdner, encoding: 'utf8', timeout: 600_000 });
  return { code: r.status, aus: `${r.stdout}\n${r.stderr}` };
};

const klagen: string[] = [];
let gelaufen = 0;
for (const skript of leser.filter((s) => !nur || s.startsWith(nur))) {
  const heil = laufe(skript);
  if (heil.code !== 0) {
    klagen.push(`${skript}: rot, obwohl nur Dateien umgezogen sind\n${heil.aus.slice(0, 1500)}`);
    continue;
  }
  for (const [, datei, alt, neu, meldung] of PROBEN.filter((p) => p[0] === skript)) {
    gelaufen += 1;
    const ort = join(probeOrdner, neuerOrt(datei));
    const vorher = readFileSync(ort, 'utf8');
    if (alt !== null && !vorher.includes(alt)) {
      klagen.push(`${skript}: „${alt}" steht nicht mehr in ${datei} — die Gegenprobe braucht eine neue Stelle`);
      continue;
    }
    writeFileSync(ort, alt === null ? `${vorher}\n${neu}\n` : vorher.replaceAll(alt, neu));
    const { code, aus } = laufe(skript);
    writeFileSync(ort, vorher);
    if (code === 0) klagen.push(`${skript}: der Verstoss in ${neuerOrt(datei)} bleibt unbemerkt (${alt ?? neu})`);
    else if (!aus.includes(meldung)) klagen.push(`${skript}: rot, aber ohne „${meldung}"\n${aus.slice(0, 1500)}`);
  }
}
if (nur && gelaufen === 0) klagen.push(`kein Skript beginnt mit „${nur}"`);
assert.equal(klagen.length, 0, `Gegenproben:\n\n${klagen.join('\n\n')}`);
console.log(`✓ ${gelaufen} Verstoesse in umgezogenen Dateien, jeder gemeldet`);
console.log('\nsources:check ok');
