// ───────────────────────────────────────────────────────────────────────────
// Texte in den Rechenmodulen — ohne an die Oberflaeche gebunden zu sein.
//
// WARUM ES DAS GIBT (#201). Pruefbericht, Kreisliste, Blaetter und Rueckweg
// bildeten ihre Saetze und Spaltenkoepfe fest auf Deutsch, weil `src/core/`
// das `t()` der Oberflaeche nicht kennt: `i18n/index.ts` haengt am uiStore, und
// ein Rechenmodul darf keinen Speicher der Oberflaeche einlesen. Die englische
// Oberflaeche zeigte deshalb deutsche Befunde.
//
// Der Uebersetzer kommt jetzt als LETZTER Parameter herein. Ohne ihn gilt die
// Quellsprache (E-28: Englisch) — ein vergessener Parameter zeigt also den
// englischen Text und nie eine Kennung. Die Aufrufe heissen auch hier
// `t('schluessel', 'English')`, damit `i18n:check` und `lang:check` sie sehen.
// ───────────────────────────────────────────────────────────────────────────

/** Liefert den Text zu einem Schluessel; `en` ist der Quelltext. */
export type Translate = (key: string, en: string) => string;

/** Der Uebersetzer ohne Uebersetzung: der englische Quelltext. */
export const sourceText: Translate = (_key, en) => en;

/**
 * Platzhalter einsetzen: format(t('x', 'Delete all {n}'), { n: 5 }).
 *
 * WARUM ES DAS BRAUCHT, statt einen Satz aus mehreren `t()`-Aufrufen
 * zusammenzusetzen: die Wortstellung gehoert zur Sprache. „Alle {n} löschen"
 * und „Delete all {n}" stellen Zahl und Verb verschieden; wer den Satz aus
 * Bruchstuecken baut, friert eine Reihenfolge ein und bekommt in jeder
 * weiteren Sprache Kauderwelsch. Ein Schluessel, ein ganzer Satz.
 */
export function format(vorlage: string, werte: Record<string, string | number>): string {
  return vorlage.replace(/\{(\w+)\}/g, (_, k) => (werte[k] === undefined ? `{${k}}` : String(werte[k])));
}
