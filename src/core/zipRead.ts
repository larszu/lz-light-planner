// ZIP lesen — gerade so viel, wie eine GDTF-Datei braucht: Zentralverzeichnis,
// Methode 0 (stored) und 8 (deflate). Entpackt wird mit `DecompressionStream`,
// das Browser, Electron und Node gleichermassen haben; kein Paket dafuer.

export interface ZipEntry { name: string; method: number; crc: number; offset: number; compressed: number }

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** Pruefsumme eines ZIP-Eintrags, beim Lesen und beim Schreiben (`zipStore`). */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export function zipEntries(b: Uint8Array): ZipEntry[] {
  // End of Central Directory: von hinten suchen, der Kommentar darf bis 64 KiB lang sein.
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('broken zip directory');
    const method = u16(b, p + 10);
    const crc = u32(b, p + 16);
    const compressed = u32(b, p + 20);
    const nameLen = u16(b, p + 28);
    const extraLen = u16(b, p + 30);
    const commentLen = u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    // Die Daten beginnen hinter dem LOKALEN Kopf, dessen Extrafeld anders lang sein kann.
    const offset = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    out.push({ name, method, crc, offset, compressed });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export async function zipRead(b: Uint8Array, e: ZipEntry): Promise<Uint8Array> {
  const raw = b.slice(e.offset, e.offset + e.compressed);
  if (e.method !== 0 && e.method !== 8) throw new Error(`zip method ${e.method} not supported`);
  const data = e.method === 0 ? raw : await inflate(raw);
  // Ein gekipptes Byte kann lesbares XML ergeben, etwa Offset="4" statt "5".
  // Das merkt nur die Pruefsumme.
  if (!data || crc32(data) !== e.crc) throw new Error(`${e.name} in the zip file is damaged`);
  return data;
}

/** `null`, wenn die gepackten Daten kaputt sind; der Browser sagt dazu nur „Failed to fetch". */
async function inflate(raw: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).arrayBuffer().then((d) => new Uint8Array(d), () => null);
}
