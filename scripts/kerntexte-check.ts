// ───────────────────────────────────────────────────────────────────────────
// Deutsche Texte im Quelltext, die an `t()` vorbeigehen — auch in `src/core/`.
//
// WARUM ES DAS GIBT (#201). `quellsprache-check.ts` liest, was gerendert wird:
// JSX, Attribute und die Fallbacks der `t()`-Aufrufe. Pruefbericht, Kreisliste,
// Blaetter und Pult-Rueckweg bildeten ihre Saetze aber in `src/core/` und gaben
// fertige Zeichenketten zurueck. Dort sah sie niemand, und die englische
// Oberflaeche zeigte deutsche Befunde und Spaltenkoepfe.
//
// WIE GEMESSEN WIRD. Jede Zeichenkette aus dem Syntaxbaum — Kommentare und
// `t()`-Fallbacks sind damit von selbst draussen. Deutsch ist, was einen Umlaut
// traegt oder ein Wort enthaelt, das im deutschen Woerterbuch steht und in
// keinem englischen Quelltext vorkommt. Die Wortliste pflegt sich dadurch
// selbst: mit jeder Uebersetzung wird der Check schaerfer.
//
// WAS ER NICHT MELDET. Kennungen (klein, ohne Leerzeichen, ohne Umlaut) sind
// Schluessel und keine Texte; die Bezeichner dieses Repos sind deutsch.
// Ausnahmen stehen unten mit Grund — und eine Ausnahme, die nichts mehr
// trifft, ist rot: sie deckte sonst den naechsten Fund mit ab.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { de } from '../src/i18n/de';

const SRC = join(new URL('../', import.meta.url).pathname, 'src');

/** Verzeichnisse, die eine andere Quelle oder keine Oberflaeche haben. */
const AUSSEN = [
  'avplan/', // vendorte Kopien — Aenderungen gehoeren an die Quelle
  'i18n/', // das Woerterbuch selbst
  'test/', // Pruefstaende, nicht im Paket
];

/** Woerter, die in beiden Sprachen gleich geschrieben sind (Geraetegattungen, Formelzeichen). */
const BEIDE = new Set(['wash', 'blinder', 'color', 'pro', 'cos', 'dir', 'original', 'plotter']);

/** Datei → Muster der erlaubten Texte, mit Grund. */
const AUSNAHMEN: readonly { datei: string; muster: RegExp; grund: string }[] = [
  { datei: 'core/consolePatch.ts', muster: /^gerätetyp$/, grund: 'Kopfzeile, die der Rueckweg vom Pult LIEST: aeltere deutsche Dateien bleiben lesbar' },
  { datei: 'core/photometrics.ts', muster: /^ungleichmäßig$/, grund: 'Kennung der Bewertung; den Text bildet der Dialog' },
  { datei: 'components/ScheduleDialog.tsx', muster: /^ungleichmäßig$/, grund: 'dieselbe Kennung im `case`' },
  { datei: 'core/patch.ts', muster: /^Fixture\.dmxChannels — Herkunft/, grund: 'Beleg im Modus, wird mitgespeichert' },
  { datei: 'core/mvrExport.ts', muster: /^Lichtplan$/, grund: 'geht in die feste Kennung der MVR-Ebene ein; ein anderer Text gaebe ihr eine neue' },
  { datei: 'integration/equipment.ts', muster: /./, grund: 'Eigenschaftsnamen im Austausch mit Cable Planner; dort liegen sie schon in Projekten' },
  { datei: 'inventory/portable.ts', muster: /ohne Nummer|\(Herstellernummer\)/, grund: 'gemeinsames Austauschmodul der Planer, Vertrag in inventory-contract-check' },
  { datei: 'utils/aiExtract.ts', muster: /Datenblatt|Winkel|Farbtemperatur|Gewicht|Schutzart|Referenz|Beleuchtungsstärke|Messabstand|Lichtstrom|Quelle/, grund: 'Auftrag an das Sprachmodell, kein Text der Oberflaeche' },
  { datei: 'components/SettingsDialog.tsx', muster: /^Deutsch$/, grund: 'Eigenname der Sprache' },
  { datei: 'core/fixtureLibrary.ts', muster: /Reflektor/, grund: 'Eintrag im Geraetekatalog; Aenderungen laufen ueber die Bibliothek' },
];

const woerter = (s: string): string[] => s.toLowerCase().match(/\p{L}{3,}/gu) ?? [];

const dateien: string[] = [];
const geh = (dir: string): void => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { geh(p); continue; }
    const rel = relative(SRC, p).split(sep).join('/');
    if (/\.tsx?$/.test(name) && !AUSSEN.some((a) => rel.startsWith(a))) dateien.push(rel);
  }
};
geh(SRC);

interface Fund { datei: string; zeile: number; text: string }

/** Alle Zeichenketten einer Datei, getrennt nach „in `t()`" und „daneben". */
const lese = (datei: string, quelle: string): { fallbacks: string[]; uebrig: Fund[] } => {
  const baum = ts.createSourceFile(datei, quelle, ts.ScriptTarget.Latest, true,
    datei.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const fallbacks: string[] = [];
  const uebrig: Fund[] = [];
  const besuche = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) return;
    if (ts.isCallExpression(n)) {
      const name = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText(baum);
      const uebersetzt = name === 't' || name === 'tr' || name === 'translate';
      if (uebersetzt) {
        for (const a of n.arguments) {
          if (ts.isStringLiteralLike(a)) fallbacks.push(a.text); else besuche(a);
        }
        return;
      }
    }
    if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n)
      || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      const text = n.text.trim().replace(/\s+/g, ' ');
      if (text) uebrig.push({ datei, zeile: baum.getLineAndCharacterOfPosition(n.getStart(baum)).line + 1, text });
    }
    n.forEachChild(besuche);
  };
  besuche(baum);
  return { fallbacks, uebrig };
};

const gelesen = dateien.map((d) => lese(d, readFileSync(join(SRC, d), 'utf8')));
const englisch = new Set(gelesen.flatMap((g) => g.fallbacks).flatMap(woerter));
const deutsch = new Set(Object.values(de).flatMap(woerter).filter((w) => !englisch.has(w) && !BEIDE.has(w)));

const istKennung = (s: string): boolean =>
  /^[a-z0-9_.:#/-]+$/.test(s) || /^[A-Z_]+$/.test(s) || /^https?:/.test(s)
  // Klassenlisten: „sp-ist sp-ist-start"
  || s.split(' ').every((x) => /^[a-z0-9]+(-[a-z0-9]*)+$/.test(x));
const istDeutsch = (s: string): boolean =>
  /[äöüßÄÖÜ]/.test(s) || (!istKennung(s) && woerter(s).some((w) => deutsch.has(w)));

const benutzt = new Set<number>();
const funde: Fund[] = [];
for (const f of gelesen.flatMap((g) => g.uebrig)) {
  if (!istDeutsch(f.text)) continue;
  const i = AUSNAHMEN.findIndex((a) => a.datei === f.datei && a.muster.test(f.text));
  if (i >= 0) benutzt.add(i); else funde.push(f);
}

assert.deepEqual(
  funde.map((f) => `${f.datei}:${f.zeile} ${f.text.slice(0, 90)}`),
  [],
  'Deutscher Text ausserhalb von t() — auf Englisch schreiben, ueber t() fuehren und in i18n/de.ts uebersetzen',
);
assert.deepEqual(
  AUSNAHMEN.filter((_, i) => !benutzt.has(i)).map((a) => `${a.datei} ${a.muster}`),
  [],
  'Eine Ausnahme trifft nichts mehr — streichen',
);

// ── Gegenproben: der Check muss sehen, wofuer es ihn gibt ──────────────────
assert.ok(deutsch.size > 500, `nur ${deutsch.size} deutsche Woerter — das Woerterbuch wurde nicht gelesen`);
assert.ok(gelesen.flatMap((g) => g.uebrig).length > 1000, 'kaum Zeichenketten gefunden — der Syntaxbaum wird nicht gelesen');
for (const alt of ['Keine Traverse definiert', 'Kanal', '3 Leuchte(n) ohne Gewicht', 'Bestellen', 'Stecker']) {
  assert.ok(istDeutsch(alt), `„${alt}" ginge durch`);
}
for (const en of ['No truss defined', 'Channel', 'ende-ohne-start', 'LED Wash', 'Position (x,y)']) {
  assert.ok(!istDeutsch(en), `„${en}" wuerde faelschlich gemeldet`);
}
const probe = lese('probe.ts', "const a = t('k', 'Kanal'); const b = `Verteiler ${n}`; // Kanal\n");
assert.deepEqual(probe.uebrig.map((x) => x.text), ['Verteiler'], 't()-Fallback oder Kommentar wird mitgezaehlt');

console.log(`OK kerntexte-check: ${dateien.length} Dateien, kein deutscher Text ausserhalb von t().`);
