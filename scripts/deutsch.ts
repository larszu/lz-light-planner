// ───────────────────────────────────────────────────────────────────────────
// Die deutsche Fassung der Rechenmodule fuer die Pruefskripte.
//
// `src/core/` spricht seit #201 die Sprache, die man ihm gibt; ohne Angabe
// Englisch. Viele Pruefungen fragen nach dem deutschen Wortlaut — und genau
// den sollen sie weiter pruefen, also mit dem echten Woerterbuch und nicht mit
// einer zweiten Liste. Ein fehlender Eintrag faellt hier laut um, statt still
// den englischen Text durchzulassen.
// ───────────────────────────────────────────────────────────────────────────
import type { Translate } from '../src/core/text.ts';
import { de } from '../src/i18n/de.ts';

export const tDe: Translate = (key, en) => {
  const text = de[key];
  if (text === undefined) throw new Error(`i18n/de.ts kennt „${key}" nicht (${en})`);
  return text;
};

/** Setzt den deutschen Uebersetzer an die Stelle, an der die Funktion ihn erwartet. */
export const aufDeutsch = <F extends (...a: never[]) => unknown>(fn: F, stelle: number): F =>
  ((...a: unknown[]) => {
    const alle = [...a];
    while (alle.length < stelle) alle.push(undefined);
    if (alle[stelle] === undefined) alle[stelle] = tDe;
    return (fn as unknown as (...x: unknown[]) => unknown)(...alle);
  }) as unknown as F;
