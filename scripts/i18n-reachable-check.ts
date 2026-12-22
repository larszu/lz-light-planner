// Headless-Check fuer die i18n-Abdeckung der ERREICHBAREN Oberflaeche.
// Lauf: `npm run i18n:check`  (node --experimental-strip-types).
//
// WAS HIER SCHIEFLIEF. Das englische Woerterbuch hatte 42 Eintraege, und
// **40 davon bedienten toten Code**:
//
//   src/components/MenuBar.tsx   24 t()-Aufrufe   wird nirgends importiert
//   src/components/Toolbar.tsx   12 t()-Aufrufe   wird nirgends importiert
//
// `App.tsx` rendert stattdessen TopBar und ToolRail. Der einzige substanzielle
// Dialog mit uebersetzten Strings -- `inventory/InventoryDialog.tsx` mit 37
// Aufrufen -- hatte KEINE einzige englische Fassung.
//
// Die Uebersetzungsarbeit war also vollstaendig in Code geflossen, den niemand
// sieht, waehrend die sichtbare Oberflaeche unuebersetzt blieb. Eine reine
// Zaehlung ("42 Schluessel, sieht gut aus") haette das nie gezeigt. Dieser
// Check zaehlt deshalb nicht Schluessel, sondern gleicht ab, welche Aufrufe
// von einer GERENDERTEN Komponente kommen.
//
// Der Sprachschalter ist bis heute nicht freigelegt (B-13). Das ist die
// richtige Reihenfolge: erst die erreichbaren Strings uebersetzen, dann den
// Schalter. Umgekehrt bekaeme ein Nutzer, der Englisch waehlt, ueberwiegend
// Deutsch zu sehen -- und hielte die Funktion fuer kaputt, zu Recht.
import assert from 'node:assert/strict';
import { alleQuellen, bereichVon, quellen, samtImporten } from './lib/sources.mjs';
import { de } from '../src/i18n/de.ts';

const inhalt = new Map(alleQuellen().map((q) => [q.pfad, q.text]));

/**
 * Alles, was die App vom Einstieg aus wirklich laedt.
 *
 * Frueher galt eine Datei als gerendert, sobald irgendwer eine Datei ihres
 * NAMENS importierte. Nach dem Teilen gibt es viele gleichnamige Dateien
 * (`objects/<art>/Properties.tsx`), und die Teile eines Dialogs, den niemand
 * mehr oeffnet, importiert immer noch der Dialog selbst.
 */
const geladen = new Set(samtImporten('einstieg').map((q) => q.pfad));

/**
 * Kommentare weg, bevor gezaehlt wird.
 *
 * Ohne das zaehlt ein BELEG als Aufruf: ein Kommentar, der die Bauform
 * erklaert und dabei `t('…', '…')` woertlich zitiert, liest sich fuer den
 * Ausdruck unten wie eine Fundstelle. Genau das ist am 2026-09-11 passiert —
 * der Lauf meldete einen Schluessel namens „key", der nirgends existiert,
 * weil im Kopf von `Dock.tsx` steht, wie das Muster aussieht.
 *
 * Ein Waechter, den man nicht erklaeren darf, ohne ihn auszuloesen, wird
 * abgeschaltet. Dieselbe Korrektur traegt `rohe-farben-check.ts` seit
 * demselben Tag und `quellsprache-check.ts` schon laenger.
 */
const ohneKommentare = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/[^\n]*/gm, ' ');

/** Alle t('key', 'Deutsch')-Aufrufe einer Datei. */
const aufrufe = (s: string) =>
  [...ohneKommentare(s).matchAll(/\bt\(\s*'([^']+)'/g)].map((m) => m[1]);

/**
 * Die Schluessel der UEBERSETZUNG — seit E-28 ist das Deutsch.
 *
 * Bis zum 2026-09-09 stand hier `en`: Deutsch war die Quellsprache, Englisch
 * die Uebersetzung. Mit der Drehung ist es umgekehrt, und dieser Check misst
 * seither dasselbe in der anderen Richtung: hat jeder erreichbare Schluessel
 * eine deutsche Fassung?
 *
 * Das Woerterbuch steht in `i18n/de.ts`, ein Schluessel je Zeile, und darf in
 * Teildateien unter `i18n/de/` zerfallen. Gelesen wird der ganze Bereich.
 */
const uebersetzt = (() => {
  /** Schluessel -> die Datei(en), die ihn definieren. */
  const herkunft = new Map<string, string[]>();
  const merken = (k: string, f: string) => herkunft.set(k, [...(herkunft.get(k) ?? []), f]);

  for (const { pfad, text } of quellen('woerterbuch')) {
    for (const x of text.matchAll(/^\s*'([^']+)':/gm)) merken(x[1], pfad);
  }

  // Ein Schluessel in ZWEI Teildicts ist stiller Verlust: `{ ...a, ...b }`
  // nimmt kommentarlos den aus dem letzten Spread. Innerhalb eines
  // Objektliterals faengt tsc das ab (TS1117) -- ueber die Spreads hinweg
  // fangt es niemand, und das ist genau die Luecke, die die Aufteilung in
  // Teildicts aufgemacht hat. Solange nur ein Woerterbuch existiert, ist
  // diese Zusicherung inert.
  const doppelt = [...herkunft.entries()]
    .filter(([, fs]) => fs.length > 1)
    .map(([k, fs]) => `${k} (${fs.join(', ')})`)
    .sort();
  assert.deepEqual(
    doppelt,
    [],
    `Mehrfach definierte Schluessel: ${doppelt.join(' | ')}. Beim Spread gewinnt der ` +
      'letzte, die anderen Fassungen sind wirkungslos — ohne dass es jemand meldet.',
  );

  const keys = new Set(herkunft.keys());
  assert.ok(
    keys.size > 20,
    `Nur ${keys.size} deutsche Schluessel gefunden — das Muster passt vermutlich nicht mehr, ` +
      'und der Check wuerde gleich reihenweise Fehltreffer melden.',
  );
  // Eine Teildatei, die niemand in `de` einhaengt, steht nur im Quelltext.
  const nichtEingehaengt = [...keys].filter((k) => !(k in de)).map((k) => `${k} (${herkunft.get(k)})`);
  assert.deepEqual(nichtEingehaengt, [], 'Uebersetzt, aber nicht im Woerterbuch `de` angekommen');
  return keys;
})();

const erreichbar = new Set<string>();
const tot: Array<[string, number]> = [];

for (const [f, s] of inhalt) {
  if (bereichVon(f) === 'uebersetzer') continue; // Beispiel im Kopfkommentar
  const ks = aufrufe(s);
  if (!ks.length) continue;
  if (geladen.has(f)) ks.forEach((k) => erreichbar.add(k));
  else tot.push([f, ks.length]);
}

// ── 1. Jeder erreichbare Schluessel hat eine deutsche Fassung ───────────────
const fehlend = [...erreichbar].filter((k) => !uebersetzt.has(k)).sort();
assert.deepEqual(
  fehlend,
  [],
  `Ohne deutsche Fassung, obwohl die Stelle gerendert wird: ${fehlend.join(', ')}. ` +
    'Genau so entstand der Zustand, den dieser Check verhindert: uebersetzt wurde, ' +
    'was tot ist, waehrend die sichtbare Oberflaeche in der Quellsprache blieb.',
);

// ── 2. (entfallen mit E-28) ────────────────────────────────────────────────
//
// Hier stand: „kein deutscher Fallback ist in Wahrheit englisch". Die Frage
// gibt es nicht mehr — seit der Drehung IST der Fallback englisch. Die
// Gegenrichtung („steht deutscher Text ungewickelt herum?") misst
// `lang:check` mit dem Sprachmix-Zaehler, und zwar gruendlicher: er sieht
// auch, was gar nicht in `t()` steht. Diesen Abschnitt umzudrehen hiesse,
// zwei Laeufe fuer dieselbe Frage zu fuehren — und zwei Laeufe fuer dieselbe
// Frage laufen auseinander.

// ── 3. Der Sprachschalter ist erreichbar ────────────────────────────────────
//
// WARUM ES DAS GIBT (B-13, gemessen 2026-09-04). Die i18n-Infrastruktur war
// vollstaendig, `setLanguage` existierte, das englische Woerterbuch war
// gepflegt -- und trotzdem konnte kein Nutzer die Sprache wechseln: der
// einzige Aufruf stand in `components/MenuBar.tsx`, einer Datei, die niemand
// importiert und die `App.tsx` nie rendert. Dieselbe Form wie in Abschnitt 1,
// nur eine Ebene hoeher: gebaut, begruendet, unerreichbar.
//
// Geprueft wird deshalb nicht "gibt es `setLanguage`", sondern "ruft es
// jemand aus einer GERENDERTEN Datei". Ohne diese Unterscheidung waere der
// Check die ganze Zeit gruen gewesen.
const schalterStellen: string[] = [];
for (const [f, s] of inhalt) {
  if (['anzeigestand', 'uebersetzer'].includes(bereichVon(f)!)) continue; // Definition, nicht Aufruf
  if (!/setLanguage\s*\(/.test(s)) continue;
  if (geladen.has(f)) schalterStellen.push(f);
}
assert.ok(
  schalterStellen.length > 0,
  'Kein gerenderter Aufruf von setLanguage gefunden. Der Sprachschalter mag ' +
    'existieren -- erreichbar ist er dann nicht, und genau dieser Zustand ' +
    '(Schalter nur in der nicht gerenderten MenuBar.tsx) war B-13.',
);
console.log(`  Sprachschalter erreichbar in: ${schalterStellen.join(', ')}`);

// ── 4. Was dieser Check NICHT sagt ──────────────────────────────────────────
//
// Er prueft die Abdeckung der Schluessel, die es GIBT. Ueber Text, den nie
// jemand in `t()` gewickelt hat, sagt er nichts -- und genau so laesst sich
// seine gruene Zeile missverstehen.
//
// Gemessen 2026-09-04: upstream sassen fast alle sichtbaren Textstellen in
// Dateien mit **null** `t()`-Aufrufen (TopBar, PropertyPanel, ScheduleDialog,
// FixtureEditor …). „34 von 34 abgedeckt" und „die Oberflaeche ist
// uebersetzt" sind also zwei sehr verschiedene Aussagen. Nach #62 sind es
// hier noch 10 Komponenten mit ~365 Stellen; in der Suite-Kopie, wo der
// Sprachschalter erreichbar ist, noch eine einzige.
//
// Deshalb steht die Zahl ab jetzt unter jedem Lauf. Zusichern laesst sie sich
// nicht: es gibt keine Schwelle, die heute schon gilt.
const SICHTBAR = /(?:>[^<>{}\n]*[A-Za-zÄÖÜäöüß]{3,}[^<>{}\n]*<)|(?:(?:title|placeholder|aria-label|label)="[^"]{3,}")/g;

/**
 * Die erste Fassung zaehlte alles zwischen `>` und `<` -- und traf damit
 * TypeScript-Vergleiche:
 *
 *     if (xhr.status >= 200 && xhr.status < 300)
 *     if (x > bMaxX) bMaxX = x; if (y < bMinY) …
 *
 * `Scene3D.tsx` und `PlanCanvas.tsx` standen deshalb mit 7 bzw. 4 angeblich
 * deutschen Textstellen im Bericht. Sie haben **keine einzige**. Die Zahl,
 * die eine ueberschaetzende Zusicherung ersetzen sollte, hat selbst
 * ueberschaetzt.
 *
 * Ausgeschlossen wird, was Code-Marken traegt: `=`, `;`, `&&`, `||`, ein
 * `bezeichner.feld`, oder eine oeffnende Klammer am Anfang. Gegengeprueft an
 * den 98 Stellen, die #62 gewickelt hat: 97 davon erkennt die Regel weiter,
 * und alle 11 Falschtreffer sind weg.
 */
const CODE_MARKE = /[=;]|&&|\|\||\b\w+\.\w+/;
const sichtbareStellen = (s: string): number => {
  let n = 0;
  for (const treffer of s.match(SICHTBAR) ?? []) {
    if (treffer.startsWith('>')) {
      const innen = treffer.slice(1, -1);
      if (CODE_MARKE.test(innen) || /^\s*\(/.test(innen)) continue;
    }
    n++;
  }
  return n;
};

const ohneT: Array<[string, number]> = [];
for (const [f, s] of inhalt) {
  if (!f.endsWith('.tsx')) continue;
  if (!geladen.has(f)) continue;
  if (aufrufe(s).length) continue;
  const stellen = sichtbareStellen(s);
  if (stellen) ohneT.push([f, stellen]);
}
ohneT.sort((a, b) => b[1] - a[1]);
const stellenGesamt = ohneT.reduce((n, [, v]) => n + v, 0);

console.log(`✓ i18n: alle ${erreichbar.size} erreichbaren Schluessel haben eine deutsche Fassung`);
if (tot.length) {
  console.log('  nicht gerendert, aber uebersetzt (B-13):');
  for (const [f, n] of tot) console.log(`    ${f} — ${n} t()-Aufrufe`);
}
if (ohneT.length) {
  console.log(
    `  gerendert, aber ganz ohne t(): ${ohneT.length} Komponente(n), ` +
      `~${stellenGesamt} sichtbare Textstellen bleiben deutsch (grob geschaetzt):`,
  );
  for (const [f, n] of ohneT.slice(0, 8)) console.log(`    ${f} — ~${n}`);
  if (ohneT.length > 8) console.log(`    … ${ohneT.length - 8} weitere`);
}
console.log('\nAlle i18n-Erreichbarkeits-Checks bestanden.');
