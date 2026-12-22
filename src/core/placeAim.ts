// Setzen und zielen mit zwei Klicks (#177): der erste Klick setzt die Leuchte,
// der Kegel folgt dem Zeiger, der zweite Klick legt das Ziel fest.
//
// Gezielt wird nur, solange das Platzieren laeuft. Wer das Werkzeug wechselt
// oder das Platzieren beendet, behaelt die Leuchte mit dem Ziel von eben.
import type { Fixture, PlacedFixture } from '../types';

/** Die Leuchte, die auf ihren zweiten Klick wartet; sonst null. */
export const aimingFixture = (
  placing: Fixture | null, id: string | null, fixtures: readonly PlacedFixture[],
): string | null => (placing && id !== null && fixtures.some((f) => f.id === id) ? id : null);

export const aimAt = (fixtures: PlacedFixture[], id: string, aimX: number, aimY: number): PlacedFixture[] =>
  fixtures.map((f) => (f.id === id ? { ...f, aimX, aimY } : f));

/**
 * Abbruch zwischen den Klicks: die Leuchte verschwindet, und mit ihr der
 * Schritt im Verlauf. Sonst taete das naechste Rueckgaengig scheinbar nichts.
 * Ist seither etwas anderes dazugekommen, bleibt der Verlauf unberuehrt.
 */
export function cancelAim<S>(
  fixtures: PlacedFixture[], id: string, history: S[], stepOfPlacing: S | undefined,
): PlacedFixture[] {
  if (stepOfPlacing !== undefined && history[history.length - 1] === stepOfPlacing) history.pop();
  return fixtures.filter((f) => f.id !== id);
}
