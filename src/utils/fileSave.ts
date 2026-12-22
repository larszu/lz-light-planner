// ── Save / open files at a user-chosen location ──────────────────────
// Uses the File System Access API (Chromium, Electron) so the user can pick
// *where* a file goes; falls back to a normal download / file-input when the
// API isn't available (e.g. Firefox/Safari).
//
// ── Why there is a third way (iPhone/iPad app, docs/ios.md) ───────────
//
// In the Capacitor shell the page is served from `capacitor://localhost` and
// there is no download folder: `<a download>` does nothing, silently and
// without an error. Every export — plot, patch, schedule, order list, PDF,
// inventory — would be dead on the phone while looking like it worked.
//
// So in the native shell a file is written to the app's `Documents/` folder
// and the iOS share sheet opens on top of it: from there it goes to Files,
// Mail, AirDrop or any app that takes the type. `Documents/` is visible in
// the Files app (`UIFileSharingEnabled`), so an export survives a swiped-away
// sheet. The two Capacitor modules are imported on demand, so nothing of them
// reaches the browser bundle.

interface WritableLike { write: (b: Blob) => Promise<void>; close: () => Promise<void> }
interface FileHandleLike { name?: string; createWritable: () => Promise<WritableLike>; getFile: () => Promise<File> }
type AcceptMap = Record<string, string[]>;

/**
 * Save a Blob. Returns the chosen file name on success, or null if the user
 * cancelled the picker. Falls back to a download when no picker is available.
 */
export async function saveBlobToFile(blob: Blob, suggestedName: string, accept?: AcceptMap): Promise<string | null> {
  const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileHandleLike> }).showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker({
        suggestedName,
        types: accept ? [{ description: 'Datei', accept }] : undefined,
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return handle.name ?? suggestedName;
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return null; // user cancelled
      // any other error → fall through to the download fallback
    }
  }
  await downloadBlob(blob, suggestedName);
  return suggestedName;
}

/** True when the app runs inside the native shell (iPhone/iPad). */
export function isNativeShell(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

/** Anything iOS will not take in a file name, and leading dots, out. */
function safeName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what goes
  const clean = name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '');
  return clean.trim() || 'export';
}

/**
 * Blob → base64, the way `Filesystem.writeFile` wants it. Over `arrayBuffer()`
 * rather than `FileReader.readAsDataURL`, which would build a whole `data:` URL
 * only to have its head cut off again. In chunks, because
 * `String.fromCharCode(...everything)` blows the stack on a large PDF.
 */
async function asBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let raw = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) raw += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(raw);
}

/**
 * Hand a blob to the user: download folder in the browser and in Electron,
 * `Documents/` plus the share sheet in the iPhone/iPad app.
 */
export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const name = safeName(filename);
  if (!isNativeShell()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    // Safari still needs the blob when the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  try {
    await Filesystem.writeFile({ path: name, data: await asBase64(blob), directory: Directory.Documents });
    const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Documents });
    // A swiped-away sheet throws; the file is in Documents/ either way.
    await Share.share({ title: name, files: [uri] }).catch(() => {});
  } catch (e) {
    console.error('[ios] export failed', e);
    throw e instanceof Error ? e : new Error(String(e));
  }
}

/** A data: URL as a file — same three ways. */
export async function downloadDataUrl(dataUrl: string, filename: string): Promise<void> {
  await downloadBlob(await (await fetch(dataUrl)).blob(), filename);
}

/** Open a text file chosen by the user. Returns its name + contents, or null. */
export async function openTextFile(accept?: AcceptMap): Promise<{ name: string; text: string } | null> {
  const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileHandleLike[]> }).showOpenFilePicker;
  if (picker) {
    try {
      const [handle] = await picker({ types: accept ? [{ description: 'Datei', accept }] : undefined, multiple: false });
      const file = await handle.getFile();
      return { name: file.name, text: await file.text() };
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return null;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = Object.values(accept).flat().join(',');
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, text: await f.text() } : null);
    };
    input.click();
  });
}

/** True when the browser lets the user pick a save location. */
export const canPickSaveLocation = typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
