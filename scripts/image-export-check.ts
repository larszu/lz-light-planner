// ───────────────────────────────────────────────────────────────────────────
// Bild aus der 3D- und Render-Ansicht in waehlbarer Groesse (#173).
//
//  1. Die Groesse: Fenster, doppelt, 4K und frei; die Grenze der Grafikkarte
//     verkleinert im selben Seitenverhaeltnis und wird gemeldet.
//  2. Zwei gleich benannte Kameras ueberschreiben sich in der ZIP nicht, und
//     Umlaute im Namen kommen heil an.
//  3. Der Render laeuft wirklich in der Zielgroesse, und die Ansicht im
//     Fenster wird danach wiederhergestellt.
//  4. Ein Abbruch waehrend des Renderns oeffnet keinen Speicherdialog mehr.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runImageExport } from '../src/core/imageExport.ts';
import { resolveImageSize, uniqueNames } from '../src/core/imageSize.ts';
import { zipStore } from '../src/core/mvrExport.ts';
import { zipEntries, zipRead } from '../src/core/zipRead.ts';

const fenster = { width: 1440, height: 900, max: 16384 };
const frei = { width: 3000, height: 2000 };

assert.deepEqual(resolveImageSize('window', fenster, frei), { width: 1440, height: 900, limited: false });
assert.deepEqual(resolveImageSize('double', fenster, frei), { width: 2880, height: 1800, limited: false });
assert.deepEqual(resolveImageSize('uhd', fenster, frei), { width: 3840, height: 2160, limited: false });
assert.deepEqual(resolveImageSize('custom', fenster, frei), { width: 3000, height: 2000, limited: false });
assert.deepEqual(resolveImageSize('uhd', { ...fenster, max: 1920 }, frei), { width: 1920, height: 1080, limited: true });
for (const kaputt of [{ width: 0, height: 100 }, { width: 100, height: Number.NaN }, { width: 15, height: 100 }, { width: -5, height: -5 }]) {
  assert.equal(resolveImageSize('custom', fenster, kaputt), undefined, JSON.stringify(kaputt));
}

const namen = uniqueNames(['Mitte', 'mitte', 'Bühne/links', '', 'Mitte']);
assert.deepEqual(namen, ['Mitte', 'mitte 2', 'Bühne-links', 'View', 'Mitte 3']);
const zip = zipStore(namen.map((name, i) => ({ name: `${name}.png`, data: new Uint8Array([i, 7]) })));
const drin = zipEntries(zip);
assert.deepEqual(drin.map((e) => e.name), namen.map((n) => `${n}.png`));
assert.deepEqual([...await zipRead(zip, drin[2])], [2, 7]);
// Bit 11 nur dort, wo der Name es braucht: MVR-Dateien mit ASCII-Namen bleiben Byte fuer Byte gleich.
const kopf = (i: number): number => { const e = drin[i]; const start = e.offset - 30 - new TextEncoder().encode(e.name).length; return zip[start + 6] | (zip[start + 7] << 8); };
assert.equal(kopf(0), 0);
assert.equal(kopf(2), 0x0800);

const szene = readFileSync(new URL('../src/components/Scene3D.tsx', import.meta.url), 'utf8');
const render = szene.slice(szene.indexOf('renderImage: (width, height, through) =>'));
assert.match(render, /resize\(width, height, 1\)/, 'der Render laeuft nicht in der Zielgroesse');
assert.match(render, /drawingBufferWidth === width/, 'ein still verkleinerter Puffer faellt nicht auf');
assert.match(render, /finally \{[\s\S]{0,400}resize\(old\.size\.x, old\.size\.y, old\.ratio\)/, 'die Ansicht im Fenster bleibt verstellt');

// 4. Abbruch: vor dem Start, beim Rendern der ersten, zweiten und letzten Ansicht, beim Packen.
const lauf = async (abbruchBei: string, kaputt = -1): Promise<string[]> => {
  const schritte: string[] = [];
  const abbruch = new AbortController();
  const tu = (s: string): void => { schritte.push(s); if (s === abbruchBei) abbruch.abort(); };
  tu('start');
  schritte.push(await runImageExport<number>({
    count: 3,
    signal: abbruch.signal,
    render: async (i) => { tu(`bild ${i}`); return i === kaputt ? null : i; },
    pack: async (bilder) => { tu(`packen ${bilder.join()}`); return new Blob([]); },
    save: async () => { tu('speichern'); },
  }));
  return schritte;
};
assert.deepEqual(await lauf(''), ['start', 'bild 0', 'bild 1', 'bild 2', 'packen 0,1,2', 'speichern', 'done']);
assert.deepEqual(await lauf('start'), ['start', 'cancelled']);
assert.deepEqual(await lauf('bild 0'), ['start', 'bild 0', 'cancelled'], 'nach dem Abbruch wird weitergerendert');
assert.deepEqual(await lauf('bild 2'), ['start', 'bild 0', 'bild 1', 'bild 2', 'cancelled']);
assert.deepEqual((await lauf('packen 0,1,2')).at(-1), 'cancelled');
assert.ok(!(await lauf('packen 0,1,2')).includes('speichern'), 'nach dem Abbruch geht der Speicherdialog auf');
assert.deepEqual(await lauf('', 1), ['start', 'bild 0', 'bild 1', 'failed']);
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(app, /closeImageExport = useCallback\(\(\) => \{\s*imageAbort\.current\?\.abort\(\);/, 'der Dialog bricht den Export nicht ab');
assert.match(app, /runImageExport[\s\S]{0,200}signal: abort\.signal/, 'der Export fragt den Abbruch nicht');

console.log('OK image-export-check: Groessen, Grenze der Grafikkarte, Dateinamen, ZIP und Abbruch stimmen.');
