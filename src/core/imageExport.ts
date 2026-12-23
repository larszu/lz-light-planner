// ───────────────────────────────────────────────────────────────────────────
// Der Ablauf des Bild-Exports: Ansicht fuer Ansicht rendern, dann speichern.
//
// Ein 4K-Render dauert Sekunden. Bricht der Nutzer in der Zeit ab, darf danach
// kein Speicherdialog mehr aufgehen. Darum wird das Signal nach jedem Schritt
// gefragt, zuletzt unmittelbar vor dem Speichern.
// ───────────────────────────────────────────────────────────────────────────

export type ImageExportResult = 'done' | 'failed' | 'cancelled';

export interface ImageExportSteps<T> {
  count: number;
  /** Rendert eine Ansicht; `null` heisst, die Grafikkarte hat es nicht geschafft. */
  render: (index: number) => Promise<T | null>;
  /** Packt die fertigen Bilder zur Datei. */
  pack: (images: T[]) => Promise<Blob>;
  /** Oeffnet den Speicherdialog. */
  save: (file: Blob) => Promise<unknown>;
  signal: AbortSignal;
}

export async function runImageExport<T>({ count, render, pack, save, signal }: ImageExportSteps<T>): Promise<ImageExportResult> {
  const images: T[] = [];
  for (let i = 0; i < count; i += 1) {
    if (signal.aborted) return 'cancelled';
    const image = await render(i);
    if (signal.aborted) return 'cancelled';
    if (image === null) return 'failed';
    images.push(image);
  }
  const file = await pack(images);
  if (signal.aborted) return 'cancelled';
  await save(file);
  return 'done';
}
