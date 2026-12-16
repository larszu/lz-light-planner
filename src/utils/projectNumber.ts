// Zentrale Projektnummer (`P2026-NNN`) im Projekt-Titel.
//
// Die Nummer steht in `meta.projectNumber` — von Hand eingetragen oder vom
// Desktop-Hauptprozess aus `.lzm-projekt.json` uebernommen (electron/
// lzmProjektMarker.cjs). Hier wird sie nur angezeigt: vor dem Projektnamen im
// Kopf der App und im Titelblock der Ausdrucke.
export const projectTitle = (meta: { name?: string; projectNumber?: string } | undefined, fallback = ''): string => {
  const name = meta?.name?.trim() || fallback;
  const nr = meta?.projectNumber?.trim();
  return nr ? `${nr} · ${name}`.trim() : name;
};
