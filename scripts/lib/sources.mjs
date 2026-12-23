// ───────────────────────────────────────────────────────────────────────────
// Quelltext fuer die Pruefskripte — geholt je BEREICH, nicht ueber feste Pfade.
//
// WARUM. Viele Pruefungen lesen Quelltext, und fast alle nannten dafuer eine
// Datei: `src/App.tsx`, `src/components/ScheduleDialog.tsx`, `src/App.css`.
// Genau diese Dateien werden geteilt. Danach steht die gesuchte Stelle woanders,
// und eine Pruefung nach dem Muster „das darf nicht vorkommen" bliebe gruen,
// ohne noch etwas zu lesen.
//
// WIE. Ein Bereich ist eine Aufgabe („listen", „eigenschaften", „stile") und
// kennt alle Orte, an denen ihr Quelltext steht. Zieht etwas um, aendert sich
// hier EINE Zeile und kein Pruefskript. An einen geplanten Ort: gar keine.
//
//   * Die Reihenfolge entscheidet: eine Datei gehoert zum ERSTEN Bereich, der
//     passt. Sammelbereiche („rechenkern") stehen deshalb unten.
//   * Eine Datei bringt ihren gleichnamigen Ordner mit: wer `TopBar.tsx` teilt,
//     legt die Teile nach `TopBar/`, und niemand muss etwas eintragen.
//   * `pfade` muessen da sein. `geplant` nennt Orte, die der Umbau erst anlegt.
//   * `src/components/` und `src/objects/` haben mit Absicht keinen
//     Sammelbereich. Dort liegen die grossen Dateien und spaeter ihre Teile, und
//     ein herausgeloestes Stueck fiele sonst aus seiner Pruefung, ohne dass es
//     jemand merkt.
//
// Null Dateien ist immer ein Fehler. `npm run sources:check` prueft das alles.
//
// NICHT hierher gehoeren `import`-Anweisungen aus `src/`. Ein Import laeuft
// nicht still ins Leere: fehlt das Ziel, bricht das Skript ab. Er zeigt auf die
// Einstiegsdatei eines Moduls, und wer das Modul teilt, laesst sie als
// Weiterleitung stehen (so, wie `src/types.ts` es laut Bauplan tut).
// ───────────────────────────────────────────────────────────────────────────
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Der Ordner `src/`. */
export const SRC = fileURLToPath(new URL('../../src', import.meta.url));

/** @type {Record<string, { pfade?: string[], geplant?: string[] }>} */
export const BEREICHE = {
  // ── Was der Umbau teilt (Bauplan G1a bis G3b) ───────────────────────────
  app: { pfade: ['src/App.tsx'], geplant: ['src/document/'] },
  datenmodell: { pfade: ['src/types.ts'], geplant: ['src/model/'] },
  listen: { pfade: ['src/components/ScheduleDialog.tsx'], geplant: ['src/schedule/'] },
  eigenschaften: { pfade: ['src/components/PropertyPanel.tsx'], geplant: ['src/objects/*/Properties.tsx'] },
  zeichenflaeche: { pfade: ['src/components/PlanCanvas.tsx'], geplant: ['src/plan2d/'] },
  planobjekte: { pfade: ['src/utils/fixtureSymbols.ts'], geplant: ['src/objects/*/plan2d.ts', 'src/objects/*/tools.ts'] },
  szene3d: { pfade: ['src/components/Scene3D.tsx'], geplant: ['src/view3d/', 'src/objects/*/view3d.ts'] },
  objektregister: { geplant: ['src/objects/registry.ts'] },
  woerterbuch: { pfade: ['src/i18n/de.ts'] },
  stile: { pfade: ['src/App.css', 'src/index.css', 'src/native/mobile.css'], geplant: ['src/styles/'] },

  // ── Oberflaeche ─────────────────────────────────────────────────────────
  kopfzeile: { pfade: ['src/components/TopBar.tsx'] },
  menueleiste: { pfade: ['src/components/TopMenu.tsx'] },
  menuemodell: { pfade: ['src/components/menuModel.ts'] },
  befehlspalette: { pfade: ['src/components/CommandPalette.tsx'] },
  einstellungen: { pfade: ['src/components/SettingsDialog.tsx'] },
  seitenpanel: { pfade: ['src/components/SeitenPanel.tsx'] },
  signet: { pfade: ['src/components/Signet.tsx'] },
  themaschalter: { pfade: ['src/components/ThemaSchalter.tsx'] },
  fehlerbild: { pfade: ['src/components/ErrorBoundary.tsx'] },
  ablaufliste: { pfade: ['src/components/ScenePanel.tsx'] },
  leuchteneditor: { pfade: ['src/components/FixtureEditor.tsx'] },
  dmxbelegung: { pfade: ['src/components/DmxLayoutEditor.tsx', 'src/components/DmxInputDialog.tsx'] },
  projektdialog: { pfade: ['src/components/ProjectDialog.tsx'] },
  versionsdialog: { pfade: ['src/components/VersionDialog.tsx'] },
  aenderungsdialog: { pfade: ['src/components/ChangesDialog.tsx'] },
  vergleichsansicht: { pfade: ['src/components/DiffView.tsx'] },
  luxabnahme: { pfade: ['src/components/LuxAcceptanceDialog.tsx'] },
  belichtungsmesser: { pfade: ['src/components/SubjectMeter.tsx'] },
  lagerdialog: { pfade: ['src/inventory/InventoryDialog.tsx'] },
  geraetebibliothek: {
    pfade: [
      'src/store/deviceLibraryStore.ts', 'src/core/deviceLibrary.ts', 'src/core/deviceLibraryClient.ts',
      'src/components/DeviceLibrary*.tsx', 'src/components/deviceLibraryText.ts',
    ],
  },
  // Bauteile, nach denen bisher keine Pruefung einzeln fragt.
  bedienung: {
    pfade: [
      'src/components/AboutDialog.tsx', 'src/components/AreaLightDialog.tsx', 'src/components/CanvasActions.tsx',
      'src/components/Dock.tsx', 'src/components/FloorPlanPanel.tsx', 'src/components/Icon.tsx',
      'src/components/ImageExportDialog.tsx', 'src/components/LayersPanel.tsx', 'src/components/PersonLookEditor.tsx', 'src/components/PlotExportDialog.tsx',
      'src/components/ScaleDialog.tsx', 'src/components/Sidebar.tsx', 'src/components/StatusBar.tsx',
      'src/components/SunSection.tsx', 'src/components/ThreePointDialog.tsx', 'src/components/ToolRail.tsx',
      'src/components/UpdateDialog.tsx',
      'src/components/ViewPanel.tsx',
    ],
  },

  // ── Einzelne Module, nach denen eine Pruefung fragt ─────────────────────
  istzeiten: { pfade: ['src/core/actuals.ts'] },
  neutaktung: { pfade: ['src/core/retime.ts'] },
  ablaufrechte: { pfade: ['src/core/orderAccess.ts'] },
  abgleich: { pfade: ['src/core/rigMerge.ts'] },
  pultrueckweg: { pfade: ['src/core/consolePatch.ts'] },
  mvr: { pfade: ['src/core/mvrExport.ts', 'src/core/mvrIdentity.ts'] },
  fussabdruck: { pfade: ['src/core/patch.ts'] },
  photometrie: { pfade: ['src/core/photometrics.ts'] },
  leuchtenkatalog: { pfade: ['src/core/fixtureLibrary.ts'] },
  hostvertrag: { pfade: ['src/integration/hostAdapter.ts'] },
  geraeteaustausch: { pfade: ['src/integration/equipment.ts'] },
  lageraustausch: { pfade: ['src/inventory/portable.ts'] },
  datenblattleser: { pfade: ['src/utils/aiExtract.ts'] },
  plandruck: { pfade: ['src/utils/plotExport.ts', 'src/utils/plotPage.ts', 'src/utils/pdfExport.ts'] },
  versionsspeicher: { pfade: ['src/utils/versionStore.ts'] },
  uebersetzer: { pfade: ['src/i18n/index.ts'] },
  anzeigestand: { pfade: ['src/store/uiStore.ts'] },

  // ── Sammelbereiche: alles, was oben keinen eigenen Namen hat ────────────
  rechenkern: { pfade: ['src/core/'] },
  lager: { pfade: ['src/inventory/'] },
  speicher: { pfade: ['src/store/'] },
  hilfen: { pfade: ['src/utils/', 'src/lib/'] },
  hostanschluss: { pfade: ['src/integration/'] },
  huellen: { pfade: ['src/native/'] },
  einstieg: { pfade: ['src/main.tsx', 'src/index.ts', 'src/LightPlanner.tsx', 'src/version.ts', 'src/vite-env.d.ts'] },
  pruefstaende: { pfade: ['src/test/'] },
  // Kopien aus der Suite (ADR-015); hier nicht aenderbar, `kopien:check` rechnet sie nach.
  suitekopien: { pfade: ['src/avplan/'] },
};

const ausdruck = (stueck) => stueck.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*');

const ausdruecke = new Map();
/** Trifft `pfad` das Muster? Ein Ordner endet auf `/`, eine Datei bringt ihren gleichnamigen Ordner mit. */
export const trifft = (muster, pfad) => {
  if (!ausdruecke.has(muster)) {
    ausdruecke.set(muster, new RegExp(muster.endsWith('/')
      ? `^${ausdruck(muster)}`
      : `^(?:${ausdruck(muster)}|${ausdruck(muster.replace(/\.[^./]+$/, '/'))}.*)$`));
  }
  return ausdruecke.get(muster).test(pfad);
};

let liste;
/** Alle Quelldateien unter `src/`, als `src/…` mit `/`. */
export const quellpfade = () => {
  liste ??= readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(?:tsx?|css)$/.test(e.name))
    .map((e) => posix.join('src', e.parentPath.slice(SRC.length).replaceAll('\\', '/'), e.name))
    .sort();
  return liste;
};

/**
 * Der Bereich, zu dem eine Datei gehoert, oder `undefined`.
 *
 * Ein Stilblatt gehoert zu `stile`, wo immer es liegt. Neben einem Reiter in
 * `src/schedule/` zaehlte es sonst zu den Listen, und keine Stilpruefung laese es.
 */
export const bereichVon = (pfad) => {
  if (pfad.endsWith('.css') && !trifft('src/avplan/', pfad)) return 'stile';
  return Object.keys(BEREICHE).find((b) => [...(BEREICHE[b].pfade ?? []), ...(BEREICHE[b].geplant ?? [])].some((m) => trifft(m, pfad)));
};

const gelesen = new Map();
const lies = (pfad) => {
  if (!gelesen.has(pfad)) gelesen.set(pfad, { pfad, text: readFileSync(join(SRC, '..', pfad), 'utf8') });
  return gelesen.get(pfad);
};

/** Die Dateien der genannten Bereiche, je `{ pfad, text }`. Fehlt etwas, bricht der Lauf ab. */
export function quellen(...bereiche) {
  if (bereiche.length === 0) throw new Error('quellen(): kein Bereich genannt');
  return bereiche.flatMap((b) => {
    const bereich = BEREICHE[b];
    if (!bereich) throw new Error(`Den Bereich „${b}" gibt es nicht (scripts/lib/sources.mjs)`);
    const dateien = quellpfade().filter((p) => bereichVon(p) === b);
    for (const muster of bereich.pfade ?? []) {
      if (!dateien.some((p) => trifft(muster, p))) {
        throw new Error(`Bereich „${b}": ${muster} trifft keine Datei. Umgezogen? Dann den Pfad in scripts/lib/sources.mjs nachziehen.`);
      }
    }
    if (dateien.length === 0) throw new Error(`Bereich „${b}" ist leer — die Pruefung liest nichts.`);
    return dateien.map(lies);
  });
}

/** Alle `.ts`- und `.tsx`-Dateien, auf Wunsch ohne einzelne Bereiche. */
export function alleQuellen({ ohne = [] } = {}) {
  for (const b of ohne) if (!BEREICHE[b]) throw new Error(`Den Bereich „${b}" gibt es nicht (scripts/lib/sources.mjs)`);
  const dateien = quellpfade().filter((p) => /\.tsx?$/.test(p) && !ohne.includes(bereichVon(p)));
  if (dateien.length === 0) throw new Error('Unter src/ steht keine Quelldatei — die Pruefung liest nichts.');
  return dateien.map(lies);
}

/**
 * Quelltext ohne Kommentare. Wer eine abgeschaffte Bauform verbietet, muss sie
 * in der Begruendung zitieren duerfen: erst die Kommentare weg, dann pruefen.
 *
 * Vor `/*` muss ein Leerraum oder eine Klammer stehen. Sonst begaenne in
 * `'image/*'` ein Kommentar, und alles bis zum naechsten waere weg.
 */
export const ohneKommentare = (text) =>
  text.replace(/(^|[\s{(,;=>[])\/\*[\s\S]*?\*\//g, '$1').replace(/^[ \t]*\/\/.*$/gm, '');

/** Der Quelltext der Bereiche am Stueck. */
export const quelltext = (...bereiche) => quellen(...bereiche).map((q) => q.text).join('\n');
/** Dasselbe ohne Kommentare, je Datei entfernt: ein offener Kommentar frisst keine zweite Datei. */
export const quellcode = (...bereiche) => quellen(...bereiche).map((q) => ohneKommentare(q.text)).join('\n');

/**
 * Die eine Datei, in der eine Marke steht, mit dem Text ab der Marke.
 *
 * Fuer Pruefungen, die einen Ausschnitt lesen („was steht in den 900 Zeichen
 * danach"): am zusammengesetzten Text liefe der Ausschnitt in die naechste Datei.
 */
export function ausschnitt(marke, ...bereiche) {
  for (const q of quellen(...bereiche)) {
    const i = q.text.indexOf(marke);
    if (i >= 0) return { ...q, ab: i, rest: q.text.slice(i) };
  }
  throw new Error(`„${marke}" steht nicht im Bereich ${bereiche.join(', ')} — die Pruefung misst sonst nichts.`);
}

// ── Syntaxbaum und Importe ─────────────────────────────────────────────────

const lade = createRequire(import.meta.url);

/** Der Syntaxbaum einer Datei. TypeScript wird erst geladen, wenn ihn ein Skript braucht. */
export const syntaxbaum = ({ pfad, text }) => {
  const ts = lade('typescript');
  return ts.createSourceFile(pfad, text, ts.ScriptTarget.Latest, true);
};

/**
 * Die relativen Importe einer Datei: `{ ziel, ab, bis, nurTyp }`, `ab` und
 * `bis` umfassen die Anfuehrungszeichen.
 *
 * Aus dem Syntaxbaum und nicht mit einem Ausdruck: der uebersah doppelte
 * Anfuehrungszeichen und jeden Import, in dessen Klammer ein Kommentar mit
 * Apostroph steht. Die Datei galt dann als nicht geladen, und niemand pruefte sie.
 */
export function importe(quelle) {
  const ts = lade('typescript');
  const raus = [];
  const merke = (n, nurTyp) => {
    if (n && ts.isStringLiteralLike(n) && n.text.startsWith('.')) raus.push({ ziel: n.text, ab: n.getStart(), bis: n.end, nurTyp });
  };
  const besuche = (n) => {
    if (ts.isImportDeclaration(n)) merke(n.moduleSpecifier, n.importClause?.isTypeOnly ?? false);
    else if (ts.isExportDeclaration(n)) merke(n.moduleSpecifier, n.isTypeOnly);
    else if (ts.isImportTypeNode(n)) merke(n.argument.literal, true);
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) merke(n.arguments[0], false);
    else if (ts.isNewExpression(n) && n.expression.getText() === 'URL' && n.arguments?.[1]?.getText() === 'import.meta.url') {
      merke(n.arguments[0], false);
    }
    n.forEachChild(besuche);
  };
  besuche(syntaxbaum(quelle));
  return raus;
}

/** Die Dateien unter `src/`, die eine Datei zur Laufzeit importiert (`import type` zaehlt nicht). */
const importZiele = (quelle) => importe(quelle).filter((i) => !i.nurTyp).flatMap(({ ziel }) => {
  const roh = posix.join(posix.dirname(quelle.pfad), ziel.replace(/\?.*$/, '')).replace(/\/$/, '');
  return [roh, `${roh}.ts`, `${roh}.tsx`, `${roh}/index.ts`, `${roh}/index.tsx`].find((p) => quellpfade().includes(p)) ?? [];
});

/**
 * Die Bereiche und alles, was sie zur Laufzeit importieren.
 *
 * Fuer Verbote an einem Rechenmodul („keine eigene Uhr"): ein herausgeloestes
 * Stueck heisst irgendwie und liegt irgendwo, aber das Modul importiert es.
 */
export function samtImporten(...bereiche) {
  const gefunden = new Map(quellen(...bereiche).map((q) => [q.pfad, q]));
  for (const q of gefunden.values()) {
    for (const z of importZiele(q)) if (!gefunden.has(z)) gefunden.set(z, lies(z));
  }
  return [...gefunden.values()];
}

// ── Stile ──────────────────────────────────────────────────────────────────

let regeln;
/** Alle Regeln der Stilblaetter: `{ pfad, selektor, rumpf, innen }`, `innen` sind die umgebenden @-Regeln. */
export function stilregeln() {
  regeln ??= quellen('stile').flatMap(({ pfad, text }) => {
    const css = text.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const raus = [];
    const offen = [];
    let ab = 0;
    for (const m of css.matchAll(/"[^"\n]*"|'[^'\n]*'|[{};]/g)) {
      if (!'{};'.includes(m[0])) continue;
      if (m[0] === '{') offen.push({ selektor: css.slice(ab, m.index).trim().replace(/\s+/g, ' '), von: m.index + 1 });
      if (m[0] === '}') {
        const auf = offen.pop();
        if (!auf) throw new Error(`${pfad}: eine schliessende Klammer zu viel`);
        raus.push({ pfad, selektor: auf.selektor, rumpf: css.slice(auf.von, m.index), innen: offen.map((o) => o.selektor) });
      }
      ab = m.index + 1;
    }
    if (offen.length > 0) throw new Error(`${pfad}: „${offen[0].selektor}" wird nicht geschlossen`);
    return raus;
  });
  return regeln;
}

/**
 * Der Rumpf einer Regel, gleich in welchem Stilblatt sie steht. Gibt es sie
 * mehrfach, stehen die Ruempfe hintereinander. `innen` nennt die umgebende
 * @-Regel; ohne Angabe zaehlt nur, was ausserhalb von `@media` steht.
 */
export function stilrumpf(selektor, innen = '') {
  const treffer = stilregeln().filter((r) =>
    r.innen.join(' ') === innen && (r.selektor === selektor || r.selektor.split(/,\s*/).includes(selektor)));
  if (treffer.length === 0) throw new Error(`Die Regel „${selektor}"${innen && ` in ${innen}`} fehlt in den Stilblaettern`);
  return treffer.map((r) => r.rumpf).join('\n');
}
