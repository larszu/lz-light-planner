// Die Bruecke zum Update-Dienst im Hauptprozess (`electron/updater.cjs`, #196).
// Im Browser und auf dem iPad gibt es sie nicht: dort liefert die Webseite bzw.
// der App Store die neue Fassung.

export interface UpdateCheck {
  state: 'available' | 'current' | 'offline' | 'failed' | 'unsupported';
  current: string;
  latest?: string;
  releaseDate?: string;
  notes?: string;
  /** Die App kann sich hier nicht selbst ersetzen; der Grund bestimmt den Hinweis. */
  manual?: 'mac' | 'portable' | 'unsigned' | 'other';
  /** Diese Version ist schon geladen und geprueft. */
  ready?: boolean;
  message?: string;
}

export interface UpdateStep {
  ok: boolean;
  /** Die Signatur der geladenen Datei liess sich nicht bestaetigen; die App startet sie nicht. */
  reason?: 'signature';
  message?: string;
}

export type UpdateEvent =
  | { kind: 'progress'; percent: number }
  | { kind: 'install-failed'; message?: string };

export interface UpdatesBridge {
  check: () => Promise<UpdateCheck>;
  download: () => Promise<UpdateStep>;
  install: () => Promise<UpdateStep>;
  openRelease: (version?: string) => Promise<boolean>;
  onEvent: (cb: (e: UpdateEvent) => void) => () => void;
}

export const updatesBridge = (): UpdatesBridge | undefined =>
  (globalThis as { lightPlannerUpdates?: UpdatesBridge }).lightPlannerUpdates;

/** Beim Start nachsehen: aus, bis der Nutzer es im Dialog einschaltet. */
const BEIM_START = 'lp-updates-beim-start';
export const checksOnStart = (): boolean => {
  try { return localStorage.getItem(BEIM_START) === '1'; } catch { return false; }
};
export const setChecksOnStart = (an: boolean): void => {
  try { localStorage.setItem(BEIM_START, an ? '1' : '0'); } catch { /* privates Fenster */ }
};
