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
//   5. Die Gegenprobe je Skript. In einer Kopie des Repos zieht JEDE Datei um
//      und wird geteilt: ihr Inhalt steht danach in neuen Dateien desselben
//      Bereichs, am alten Ort bleibt eine Weiterleitung. Das geschieht zweimal
//      nacheinander. Die zweite Runde trifft auf einen Stand, der schon geteilt
//      ist, so wie dieses Repo nach dem Umbau. Alle Skripte muessen dort gruen
//      sein. Dann kommt je ein Verstoss hinein, und das Skript muss ihn melden.
//
// WAS NICHT GEPRUEFT WIRD: ob eine herausgeloeste Stelle im RICHTIGEN Bereich
// landet. Wer ein Stueck Zeichenflaeche nach `src/core/` legt, nimmt es aus der
// Pruefung der Zeichenflaeche heraus; dann faellt nur auf, was dort fehlt.
//
// Lauf: `npm run sources:check`, einzeln `npm run sources:check -- stamp-check`
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  BEREICHE, SRC, ausschnitt, bereichVon, importe, ohneKommentare, quellen, quellpfade, stilrumpf, syntaxbaum,
} from './lib/sources.mjs';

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
  ['src/schedule/listen.css', 'stile'], ['src/App/kopf.css', 'stile'], ['src/avplan/shell/shell.css', 'suitekopien'],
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

// Ein uebersehener Import ist auch ein stilles Nichts: `samtImporten` haelt die Datei dann fuer nicht geladen.
assert.deepEqual(importe({ pfad: 'probe.ts', text: `
  import A from './a';
  import "./b";
  import { // don't lazy-load
    c, type C } from "./c";
  export * from './d';
  const E = lazy(() => import('./e'));
  const f = new URL('./f?url', import.meta.url);
  import type { G } from './g';
  let h: import('./h').H;
  import react from 'react';
  // import weg from './weg';
  const text = "import x from './x'";
` }).map((i: { ziel: string; nurTyp: boolean }) => i.ziel + (i.nurTyp ? ' (Typ)' : '')),
['./a', './b', './c', './d', './e', './f?url', './g (Typ)', './h (Typ)'], 'der Import-Leser uebersieht oder erfindet etwas');
console.log('✓ Importe werden in jeder Schreibweise gefunden');

// ── 5. Die Gegenprobe je Skript ────────────────────────────────────────────

/**
 * Skript, Bereich, was dort steht, was daraus wird, was das Skript melden muss.
 *
 * Genannt ist der Bereich und keine Datei: ersetzt wird, wo die Stelle gerade
 * steht. `null` heisst: der Verstoss kommt in eine neue Datei des Bereichs.
 * `{datei}` in der Meldung ist die Datei, in der er steht.
 */
type Probe = [skript: string, bereich: string, alt: string | null, neu: string, meldung: string];
const PROBEN: Probe[] = [
  ['actuals-check.ts', 'ablaufliste', 'naechsterGriff(', 'griff(', 'die Ablaufliste muss'],
  ['actuals-check.ts', 'istzeiten', null, 'export const jetzt = () => Date.now();', 'Date.now() im Modul'],
  ['ascii-drift-check.ts', 'bedienung', null, "export const probe = 'Geraete';", '{datei}'],
  ['avplan-check.ts', 'app', 'venueForeign: preservedVenueRef.current', 'venueForeign: undefined', 'schreibt venueForeign nicht'],
  ['avplan-kopien-check.ts', 'suitekopien', null, 'export const probe = 1;', 'nicht im Manifest'],
  ['brand-tokens-check.ts', 'stile', null, '.probe { color: #D6402E; }', 'Tally-Rot steht 2-mal'],
  ['brand-tokens-check.ts', 'stile', null, '.probe { border-radius: 3px; }', 'Rundung/Schatten ohne Token'],
  ['brand-tokens-check.ts', 'signet', "'var(--signal)'", "'red'", 'Der Punkt des Signets'],
  ['brand-tokens-check.ts', 'kopfzeile', '<Signet />', '', 'zeigt das Signet nicht'],
  ['brand-tokens-check.ts', 'fehlerbild', null, 'export const probe = { borderRadius: 3 };', 'ist kein Token'],
  ['brand-tokens-check.ts', 'themaschalter', 'setzeThema(', 'nichts(', 'Der Umschalter schaltet nicht'],
  ['brand-tokens-check.ts', 'befehlspalette', 'e.metaKey', 'false', 'Palette hoert nicht auf Strg/Cmd'],
  ['canvas-steuerung-check.mjs', 'zeichenflaeche', 'deselectOnClick: true', 'deselectOnClick: false', 'kein `deselectOnClick`'],
  ['console-export-check.ts', 'listen', 'consoleFileName(projectName, consoleTarget)', "'pult.csv'", 'der Dateiname kommt nicht aus dem Modul'],
  ['console-patch-check.ts', 'listen', 'return: returnPanel', 'return: null', 'Der Reiter zeigt kein Panel'],
  ['console-patch-check.ts', 'pultrueckweg', null, 'export const applyPatch = 1;', 'applyPatch'],
  ['device-library-check.ts', 'geraetebibliothek', null, 'console.log(1);', 'keine Log-Zeile'],
  ['device-library-check.ts', 'geraetebibliothek', '/guidelines`', '`', 'guidelines-outdated ohne Link'],
  ['device-library-check.ts', 'app', 'setLocalFixtures(customFixtures)', 'nichts()', 'App meldet die eigenen Profile nicht'],
  ['device-library-check.ts', 'datenmodell', null, 'export interface Probe { token: string }', 'kein Token-Feld'],
  ['device-library-check.ts', 'hostvertrag', 'deviceLibraryToken?:', 'probe?:', 'deviceLibraryToken'],
  ['dmx-live-check.ts', 'dmxbelegung', "t('dmx.gdtfDamaged'", "t('dmx.probe'", 'keine verstaendliche Meldung'],
  ['equipment-export-check.ts', 'listen', null, 'export const probe = (f: any) => f.dmxChannels > 0;', '{datei}'],
  ['fixture-groups-check.ts', 'listen', 'g.missing.length > 0', 'false', 'zeigt geloeschte Mitglieder nicht'],
  ['fixture-groups-check.ts', 'app', 'fixtureGroups={fixtureGroups}', '', 'die Gruppen erreichen den Dialog nicht'],
  ['i18n-reachable-check.ts', 'listen', null, "export const probe = (t: any) => t('probe.fehlt', 'Missing');", 'probe.fehlt'],
  ['i18n-reachable-check.ts', 'woerterbuch', null, "export const vergessen = {\n  'probe.lose': 'Lose',\n};", 'probe.lose'],
  ['image-export-check.ts', 'szene3d', 'resize(width, height, 1)', 'resize(1, 1, 1)', 'laeuft nicht in der Zielgroesse'],
  ['image-export-check.ts', 'app', 'signal: abort.signal', '', 'fragt den Abbruch nicht'],
  ['inventory-import-preview-check.ts', 'lagerdialog', null, 'window.confirm(1);', 'per window.confirm'],
  ['inventory-import-preview-check.ts', 'woerterbuch', "'inventory.previewRemoves'", "'inventory.probe'", 'inventory.previewRemoves'],
  ['kerntexte-check.ts', 'rechenkern', null, "export const probe = 'Keine Traverse';", '{datei}'],
  ['kopfzeile-check.ts', 'stile', null, '.panel-head { border-bottom: 1px solid; }', 'Die Kopflinie ist zurueck'],
  ['kopfzeile-check.ts', 'kopfzeile', null, 'export const probe = <Icon name="menu" />;', 'Der Hamburger ist zurueck'],
  ['kopfzeile-check.ts', 'menuemodell', "'menu.about'", "'menu.probe'", 'Das Hilfe-Menue'],
  ['kopfzeile-check.ts', 'menueleiste', null, "export const probe = (t: any) => t('menu.new', 'New');", 'tippt Eintraege selbst'],
  ['kopfzeile-check.ts', 'einstellungen', 'setzeThema(', 'nichts(', 'Der Thema-Schalter ruft'],
  ['kopfzeile-check.ts', 'seitenpanel', 'panel-rail', 'probe', 'keine eingeklappte Leiste'],
  ['kopfzeile-check.ts', 'app', "'32px'", "'20px'", 'nicht 32 px breit'],
  ['label-sheet-check.ts', 'listen', 'className="label-print-area"', '', 'der Druckbereich ist im Dialog nicht'],
  ['label-sheet-check.ts', 'stile', 'visibility: hidden', 'opacity: 1', 'im Druck steht der Dialog mit auf dem Bogen'],
  ['lux-acceptance-check.ts', 'app', 'onAddLuxPoint={handleAddLuxPoint}', '', 'onAddLuxPoint'],
  ['lux-acceptance-check.ts', 'menuemodell', "'menu.lux'", "'menu.probe'", 'menu\\.lux'],
  ['mvr-identity-check.ts', 'listen', 'gdtfSpecNames(', 'nichts(', 'die Kollisionen werden nicht ermittelt'],
  ['mvr-identity-check.ts', 'mvr', null, 'export const probe = () => Math.random();', 'der Zufalls-UUID-Erzeuger ist zurueck'],
  ['order-access-check.ts', 'ablaufrechte', 'columns.filter((c) => canEditColumn(columns, role, c.id, show).ok)',
    '((darf) => columns.filter((c) => darf(columns, role, c.id, show).ok))(canEditColumn)', 'fuehrt eine zweite Rechnung'],
  ['pdf-table-check.ts', 'listen', null, 'exportTable(1);exportTable(1);exportTable(1);exportTable(1);', 'eine Liste hat keinen PDF-Weg'],
  ['pdf-table-check.ts', 'listen', 'exportTable(', 'schreibe(', 'misst nichts'],
  ['plot-page-check.ts', 'plandruck', 'z(l.seiteBreite)', '595', 'schreibt die MediaBox nicht'],
  ['plot-page-check.ts', 'app', '<PlotExportDialog', '<Probe', 'der Dialog haengt nicht im App-Baum'],
  ['plot-page-check.ts', 'menuemodell', 'onExportPlot', 'probe', 'kein Menuepunkt'],
  ['power-distribution-check.ts', 'app', 'phaseTemplate={phaseTemplate}', '', 'die Vorlage erreicht den Dialog nicht'],
  ['power-distribution-check.ts', 'datenmodell', 'phaseTemplate?:', 'phaseTemplate:', 'das Feld ist pflichtig'],
  ['power-distribution-check.ts', 'listen', null, "export const probe = 'sch.perPhase';", 'die alte Beschriftung'],
  ['preflight-check.ts', 'listen', 'bericht.assumed > 0', 'false', 'die Annahmen bleiben unerwaehnt'],
  ['project-identity-check.ts', 'app', null, 'setProjectId(1);', 'ohne keepId-Fallback'],
  ['project-identity-check.ts', 'projektdialog', 'onLoad(p.data, p.id)', 'onLoad(p.data)', 'ohne p.id'],
  ['project-identity-check.ts', 'versionsspeicher', 'floorPlan: undefined', '', 'versionStore legt den Grundriss'],
  ['quellsprache-check.ts', 'bedienung', null, "export const probe = (t: any) => t('probe', 'Bitte zuerst eine Leuchte auswählen');", '{datei}'],
  // Ohne das Wort `papersPanel`: nach dem Teilen heisst der Reiter irgendwie.
  ['report-engine-check.ts', 'listen', '{row.map((c, j) => <td key={j}>{c}</td>)}', '<td>{f.fixture.name}</td>', '{datei}'],
  ['retime-check.ts', 'neutaktung', null, 'export const jetzt = () => Date.now();', 'eine eigene Uhr'],
  ['rig-cables-check.ts', 'listen', 'cableTotals(kabelWege)', '[]', 'die Summen fehlen'],
  ['rig-merge-check.ts', 'abgleich', null, 'export const perField = 1;', 'es gibt einen feldweisen Weg'],
  ['rig-merge-check.ts', 'versionsdialog', 'applyMerge(', 'nichts(', 'nichts wird uebernommen'],
  ['rohe-farben-check.ts', 'stile', null, '.probe {\n  color: #123456;\n}', '{datei}'],
  ['rohe-farben-check.ts', 'zeichenflaeche', null, "export const probe = '#1a1a2e';", '{datei} malt wieder'],
  ['rohe-farben-check.ts', 'planobjekte', null, "export const probe = ['#1a1a2e', '#2a2a3c'];", '{datei} malt wieder'],
  ['running-order-check.ts', 'app', 'moveItem(prev, id, direction)', 'prev', 'in der App nachgebaut'],
  ['running-order-check.ts', 'ablaufliste', 'ablauf.gaps.map', 'nichts', 'verschweigt die Luecken'],
  // In Kurzform, ohne `return (`: auch so darf eine herausgeloeste Liste aussehen.
  ['running-order-check.ts', 'ablaufliste', null, 'export const Liste = ({ scenes }: any) => (<ul>{scenes.map((s: any) => <li>{s.name}</li>)}</ul>);', '{datei}'],
  ['running-order-check.ts', 'datenmodell', 'parentId?: string;', 'parentId: string;', 'parentId'],
  ['shop-order-check.ts', 'listen', 'bestellung.unmatched > 0', 'false', 'die ungedeckten Zeilen bleiben unerwaehnt'],
  ['slider-groesse-check.mjs', 'stile', 'input[type="range"]::-moz-range-thumb', '.probe', 'Der Griff fuer Firefox fehlt'],
  ['slider-groesse-check.mjs', 'zeichenflaeche', null, 'export const probe = <input type="range" style={{ height: 4 }} />;', '{datei}'],
  ['spec-source-check.ts', 'leuchteneditor', 'initial?.specSource', 'undefined', 'ein bestehender Beleg geht'],
  ['spec-source-check.ts', 'eigenschaften', 'srcMark', 'probe', 'keinen Beleg-Marker'],
  ['stamp-check.ts', 'listen', 'stampForStand(', 'nichts(', 'bauen keinen Stempel'],
  ['stamp-check.ts', 'app', 'planContentFingerprint(', 'nichts(', 'Der Plan-Druck reicht keinen Stempel'],
  ['stamp-check.ts', 'plandruck', 'stampLine(info.stamp, t)', "''", 'zeichnet die Stempelzeile nicht'],
  ['subject-meter-check.ts', 'belichtungsmesser', 'walls and flags do not block them here', '', 'walls and flags'],
  ['universe-identity-check.ts', 'app', 'onSetProtocol={setDmxProtocol}', '', 'der Umschalter haengt an nichts'],
  ['universe-identity-check.ts', 'datenmodell', 'dmxProtocol?:', 'dmxProtocol:', 'das Feld ist pflichtig'],
  ['universe-identity-check.ts', 'listen', null, 'export const probe = r.value > 15;', 'die 15 steht ein zweites Mal'],
  ['updates-check.ts', 'app', 'if (!checksOnStart()) return;', '', 'prueft beim Start ungefragt'],
  ['updates-check.ts', 'menuemodell', "'menu.updates'", "'menu.probe'", 'der Menueeintrag fehlt'],
  ['version-diff-check.ts', 'versionsdialog', 'diff.unnamed.length === 0', 'true', 'VersionDialog:'],
  ['version-diff-check.ts', 'aenderungsdialog', 'diff!.unnamed.length === 0', 'true', 'ChangesDialog:'],
  ['version-diff-check.ts', 'vergleichsansicht', 'ALLE_KATEGORIEN.map', '[].map', 'DiffView nimmt die Kategorien'],
  ['work-notes-check.ts', 'datenmodell', 'workNotes?:', 'probe?:', 'ProjectData traegt die Notizen nicht'],
  ['work-notes-check.ts', 'listen', 'onToggleNote(', 'nichts(', 'eine Notiz abzuhaken'],
  ['work-notes-check.ts', 'app', '...(workNotes.length > 0 ? { workNotes } : {})', '', '0 von 4 gefunden'],
  ['zoom-grenze-check.mjs', 'bedienung', null, 'export const probe = <div onWheel={(e) => { e.preventDefault(); }} />;', '{datei}'],
  ['zoom-grenze-check.mjs', 'zeichenflaeche', "'gesturechange'", "'probe'", '`gesturechange` nicht ab'],
  ['zoom-grenze-check.mjs', 'stile', 'touch-action: none', 'touch-action: auto', 'kein `touch-action: none`'],
];

// Jedes Skript, das Quelltext liest, hat eine Gegenprobe — auch das naechste.
const leser = [...gelesen].filter(([s, g]) => s !== 'sources-check.ts' && g.lokal.includes('./lib/sources.mjs')).map(([s]) => s);
assert.deepEqual([...new Set(PROBEN.map((p) => p[0]))].sort(), leser,
  'Die Tabelle PROBEN und die Skripte, die scripts/lib/sources.mjs benutzen, gehen auseinander');

/** Wohin der Inhalt einer Datei in der Probe zieht, wenn der Bauplan einen Ort nennt. */
const GEPLANT: Record<string, string> = {
  'src/App.tsx': 'src/document/teil.tsx',
  'src/types.ts': 'src/model/index.ts', // und die Weiterleitung nennt den Ordner
  'src/components/ScheduleDialog.tsx': 'src/schedule/teil.tsx',
  'src/components/PropertyPanel.tsx': 'src/objects/leuchte/Properties.tsx',
  'src/components/PlanCanvas.tsx': 'src/plan2d/teil.tsx',
  'src/utils/fixtureSymbols.ts': 'src/objects/leuchte/plan2d.ts',
  'src/components/Scene3D.tsx': 'src/view3d/teil.tsx',
  'src/App.css': 'src/styles/teil.css',
};
const bleibt = (p: string): boolean => ['suitekopien', 'einstieg', 'pruefstaende'].includes(bereichVon(p)!);
const relativ = (von: string, nach: string): string => {
  const r = posix.relative(posix.dirname(von), nach);
  return r === '' || r.startsWith('.') ? r || '.' : `./${r}`;
};
/** `ordner/` neben einer Datei: `src/a/B.tsx` → `src/a/B/name.tsx`. */
const daneben = (p: string, name: string): string => p.replace(/(\.[^./]+)$/, `/${name}$1`);

/** Der Text einer Datei, die von `von` nach `nach` zieht: die relativen Importe zeigen weiter auf dasselbe Ziel. */
const verlegt = (text: string, von: string, nach: string): string => {
  let raus = text;
  for (const i of importe({ pfad: von, text }).reverse()) {
    raus = `${raus.slice(0, i.ab)}'${relativ(nach, posix.join(posix.dirname(von), i.ziel))}'${raus.slice(i.bis)}`;
  }
  return raus;
};

/**
 * Teilt eine Datei. Ein Bauteil gibt jede groessere Anweisung aus seinem Rumpf
 * ab: JSX als Komponente unter neuem Namen, eine Funktion oder Rechnung unter
 * ihrem alten. Ein Stilblatt zerfaellt in Abschnitte. Rechenmodule bleiben ganz,
 * die Skripte fuehren sie aus.
 */
const geteilt = (pfad: string, text: string): { rest: string; stuecke: Map<string, string> } => {
  const stuecke = new Map<string, string>();
  if (pfad.endsWith('.css')) {
    const abschnitte: string[] = [''];
    for (const regel of text.split(/(?<=\n\}\n)/)) {
      if (abschnitte.at(-1)!.length > 20_000) abschnitte.push('');
      abschnitte[abschnitte.length - 1] += regel;
    }
    abschnitte.slice(1).forEach((a, i) => stuecke.set(daneben(pfad, `abschnitt${i + 1}`), a));
    return { rest: abschnitte[0], stuecke };
  }
  if (!pfad.endsWith('.tsx')) return { rest: text, stuecke };

  const schnitte: { ab: number; bis: number; ersatz: string }[] = [];
  const schneide = (n: ts.Node, ziel?: ts.BindingName): void => {
    if (n.getText().split('\n').length < 8) return;
    let innen = n;
    while (ts.isParenthesizedExpression(innen)) innen = innen.expression;
    const jsx = ts.isJsxElement(innen) || ts.isJsxFragment(innen) || ts.isJsxSelfClosingElement(innen);
    const name = `${jsx ? 'Stueck' : 'stueck'}${stuecke.size + 1}`;
    const ort = daneben(pfad, name);
    const rumpf = verlegt(innen.getText(), pfad, ort);
    stuecke.set(ort, jsx ? `export const ${name} = () => (\n${rumpf}\n);\n`
      : ziel ? `const ${ziel.getText()} = ${rumpf};\nexport const ${name} = ${ts.isIdentifier(ziel) ? ziel.text : 0};\n`
        : `export const ${name} = () => {\n${rumpf}\n};\n`);
    schnitte.push({ ab: n.getStart(), bis: n.end, ersatz: jsx ? `<${name} />` : ziel ? name : `${name}();` });
  };
  const besuche = (n: ts.Node): void => {
    if (!ts.isBlock(n) || !ts.isFunctionLike(n.parent)) { n.forEachChild(besuche); return; }
    if (n.statements.length < 2) return; // eine einzelne Anweisung ist schon herausgeloest
    for (const a of n.statements) {
      if (ts.isExpressionStatement(a)) schneide(a);
      else if (ts.isVariableStatement(a)) for (const d of a.declarationList.declarations) if (d.initializer) schneide(d.initializer, d.name);
    }
  };
  besuche(syntaxbaum({ pfad, text }));
  let rest = text;
  for (const { ab, bis, ersatz } of schnitte.reverse()) rest = rest.slice(0, ab) + ersatz + rest.slice(bis);
  const holen = [...stuecke.keys()].map((o) => `import { ${basename(o, '.tsx')} } from '${relativ(pfad, o.slice(0, -4))}';\n`);
  return { rest: holen.join('') + rest, stuecke };
};

// Der Teiler trennt wirklich: der Reiter steht danach in einer eigenen Datei, und sein alter Name nicht.
{
  const lang = Array.from({ length: 8 }, (_, i) => `      <p>${i}</p>`).join('\n');
  const { rest, stuecke } = geteilt('src/a/B.tsx', `const B = () => {\n  const blatt = (\n    <>\n${lang}\n    </>\n  );\n  return <div>{blatt}</div>;\n};\n`);
  assert.deepEqual([...stuecke.keys()], ['src/a/B/Stueck1.tsx']);
  assert.match([...stuecke.values()][0], /^export const Stueck1 = \(\) => \(\n<>[\s\S]*<p>7<\/p>\n {4}<\/>\n\);\n$/);
  assert.equal(rest, "import { Stueck1 } from './B/Stueck1';\nconst B = () => {\n  const blatt = <Stueck1 />;\n  return <div>{blatt}</div>;\n};\n");
}

/** Eine Runde Umbau: jede Datei zieht in ihrem Bereich um und wird geteilt, am alten Ort bleibt eine Weiterleitung. */
const umgebaut = (stand: Map<string, string>): Map<string, string> => {
  const raus = new Map<string, string>();
  const lege = (pfad: string, bereich: string, text: string): void => {
    assert.ok(!stand.has(pfad) && !raus.has(pfad), `der Umbau ueberschreibt ${pfad}`);
    assert.equal(bereichVon(pfad), bereich, `${pfad} liegt nicht im Bereich ${bereich}`);
    raus.set(pfad, text);
  };
  for (const [alt, text] of stand) {
    if (bleibt(alt)) { raus.set(alt, text); continue; }
    // Der geplante Ort kann schon belegt sein: dann hat ihn der echte Umbau
    // angelegt. Sonst nebenan, und wo das den Bereich wechselte, in den
    // gleichnamigen Ordner.
    const zaehler = ['', '2', '3', '4', '5', '6', '7', '8', '9'];
    const orte = [GEPLANT[alt], ...zaehler.map((z) => alt.replace(/(\.[^./]+)$/, `Teil${z}$1`)), ...zaehler.map((z) => daneben(alt, `teil${z}`))];
    const neu = orte.find((o) => o && bereichVon(o) === bereichVon(alt) && !stand.has(o) && !raus.has(o));
    assert.ok(neu, `kein freier Ort fuer ${alt}`);
    const { rest, stuecke } = geteilt(neu, alt.endsWith('.css') ? text : verlegt(text, alt, neu));
    lege(neu, bereichVon(alt)!, rest);
    for (const [ort, stueck] of stuecke) lege(ort, bereichVon(alt)!, stueck);
    const ziel = relativ(alt, neu.replace(/(?:\/index)?\.tsx?$/, ''));
    raus.set(alt, alt.endsWith('.css')
      ? `@import '${ziel}';\n`
      : `export * from '${ziel}';\n${/^export (?:default\b|\{ default \} from)|\bas default\b/m.test(text) ? `export { default } from '${ziel}';\n` : ''}`);
  }
  return raus;
};

const heute = new Map<string, string>(quellpfade().map((p: string) => [p, readFileSync(join(SRC, '..', p), 'utf8')]));
const einmal = umgebaut(heute);
const stand = umgebaut(einmal);

const probeOrdner = mkdtempSync(join(tmpdir(), 'lp-quellen-'));
const aufraeumen = (): void => rmSync(probeOrdner, { recursive: true, force: true });
process.on('exit', aufraeumen);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(1));

for (const n of ['scripts', 'electron', '.github', 'package.json', 'index.html', 'README.md']) cpSync(join(REPO, n), join(probeOrdner, n), { recursive: true });
cpSync(SRC, join(probeOrdner, 'src'), { recursive: true });
symlinkSync(join(REPO, 'node_modules'), join(probeOrdner, 'node_modules'), 'junction');
const schreibe = (pfad: string, text: string): void => {
  mkdirSync(dirname(join(probeOrdner, pfad)), { recursive: true });
  writeFileSync(join(probeOrdner, pfad), text);
};
for (const [pfad, text] of stand) schreibe(pfad, text);
console.log(`✓ Kopie zweimal umgebaut: ${heute.size} → ${einmal.size} → ${stand.size} Dateien, jede in ihrem Bereich`);

/** Baut einen Verstoss ein. Zurueck kommt, was sich geaendert hat, der Verstoss zuerst; leer: die Stelle gibt es nicht. */
const verstoss = (bereich: string, alt: string | null, neu: string): Map<string, string> => {
  const dateien = [...stand].filter(([p]) => bereichVon(p) === bereich);
  if (alt !== null) return new Map(dateien.filter(([, t]) => t.includes(alt)).map(([p, t]) => [p, t.replaceAll(alt, neu)]));
  // Eine neue Datei neben der groessten, und die laedt sie: `i18n:check` liest nur, was die App erreicht.
  const [gross, text] = dateien.reduce((a, b) => (b[1].length > a[1].length ? b : a));
  const ort = daneben(gross, 'verstoss');
  assert.ok(!stand.has(ort) && bereichVon(ort) === bereich, `${ort} ist belegt oder liegt nicht im Bereich ${bereich}`);
  const laden = gross.endsWith('.css') ? `@import '${relativ(gross, ort)}';\n` : `import '${relativ(gross, ort.replace(/\.tsx?$/, ''))}';\n`;
  return new Map([[ort, `${neu}\n`], [gross, laden + text]]);
};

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
    klagen.push(`${skript}: rot, obwohl nur Dateien umgezogen und geteilt sind\n${heil.aus.slice(0, 1500)}`);
    continue;
  }
  for (const [, bereich, alt, neu, meldung] of PROBEN.filter((p) => p[0] === skript)) {
    gelaufen += 1;
    const geaendert = verstoss(bereich, alt, neu);
    const [datei] = geaendert.keys();
    if (!datei) {
      klagen.push(`${skript}: „${alt}" steht nicht mehr im Bereich ${bereich} — die Gegenprobe braucht eine neue Stelle`);
      continue;
    }
    for (const [pfad, text] of geaendert) schreibe(pfad, text);
    const { code, aus } = laufe(skript);
    for (const pfad of geaendert.keys()) {
      if (stand.has(pfad)) schreibe(pfad, stand.get(pfad)!); else unlinkSync(join(probeOrdner, pfad));
    }
    const erwartet = meldung.replace('{datei}', datei);
    if (code === 0) klagen.push(`${skript}: der Verstoss in ${datei} bleibt unbemerkt (${alt ?? neu})`);
    else if (!aus.includes(erwartet)) klagen.push(`${skript}: rot, aber ohne „${erwartet}"\n${aus.slice(0, 1500)}`);
  }
}
if (nur && gelaufen === 0) klagen.push(`kein Skript beginnt mit „${nur}"`);
assert.equal(klagen.length, 0, `Gegenproben:\n\n${klagen.join('\n\n')}`);
console.log(`✓ ${gelaufen} Verstoesse nach dem Umbau, jeder gemeldet`);
console.log('\nsources:check ok');
