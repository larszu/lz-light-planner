// ───────────────────────────────────────────────────────────────────────────
// Bildgroesse fuer den Export der 3D- und Render-Ansicht (#173).
//
// Der Render laeuft in der gewaehlten Groesse, er wird nicht hochskaliert.
// Die Grafikkarte begrenzt die Kantenlaenge; was darueber liegt, wird im
// selben Seitenverhaeltnis verkleinert und als `limited` gemeldet.
// ───────────────────────────────────────────────────────────────────────────

export type ImageSizeId = 'window' | 'double' | 'uhd' | 'custom';
export const IMAGE_SIZES: readonly ImageSizeId[] = ['window', 'double', 'uhd', 'custom'];

export interface PixelSize { width: number; height: number }

/** Groesse der Ansicht samt Obergrenze der Grafikkarte. */
export interface ViewSize extends PixelSize { max: number }

/** Kleiner ist kein Bild mehr, sondern ein Tippfehler. */
export const MIN_EDGE = 16;

/** Aus der Auswahl die Bildgroesse; undefined bei unbrauchbarer freier Eingabe. */
export function resolveImageSize(
  id: ImageSizeId, view: ViewSize, custom: PixelSize,
): (PixelSize & { limited: boolean }) | undefined {
  const w = id === 'uhd' ? 3840 : id === 'custom' ? custom.width : view.width * (id === 'double' ? 2 : 1);
  const h = id === 'uhd' ? 2160 : id === 'custom' ? custom.height : view.height * (id === 'double' ? 2 : 1);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < MIN_EDGE || h < MIN_EDGE) return undefined;
  const k = Math.min(1, view.max / Math.max(w, h));
  return {
    width: Math.max(1, Math.floor(w * k)),
    height: Math.max(1, Math.floor(h * k)),
    limited: k < 1,
  };
}

/** Dateiname je Ansicht; gleiche oder leere Kameranamen bekommen eine Nummer. */
export function uniqueNames(names: readonly string[]): string[] {
  const vergeben = new Set<string>();
  return names.map((roh) => {
    const basis = roh.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'View';
    let name = basis;
    for (let n = 2; vergeben.has(name.toLowerCase()); n += 1) name = `${basis} ${n}`;
    vergeben.add(name.toLowerCase());
    return name;
  });
}
