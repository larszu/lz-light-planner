// Ein kleiner XML-Leser fuer wohlgeformte Beschreibungsdateien (GDTF). Er
// liefert Elemente mit Attributen; Text, Kommentare, CDATA und Verarbeitungs-
// anweisungen werden uebersprungen. Kein DOMParser, damit dieselbe Deutung im
// Browser und in den Node-Pruefungen laeuft.
//
// Eine beschaedigte Datei ist ein Fehler (`XmlDamaged`), kein halbes Ergebnis:
// sonst fehlten die hinteren Modi eines Geraets, ohne dass es jemand erfaehrt.
// Dafuer genuegt ein Byte: fehlt vor `DMXMode` das `<`, schliesst dessen
// Ende-Tag die ganze Liste.

export interface XmlEl {
  tag: string;
  attrs: Record<string, string>;
  children: XmlEl[];
}

/** Nicht wohlgeformt: die Datei ist abgeschnitten, oder darin fehlt etwas. */
export class XmlDamaged extends Error {
  // Der Text zitiert die Datei, und dort kann ein Name beliebig lang sein.
  constructor(what: string) { super(`damaged XML: ${what.slice(0, 80)}`); this.name = 'XmlDamaged'; }
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENT[e] ?? m;
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    if (code > 0x10ffff) throw new XmlDamaged(`no such character ${m}`);
    return String.fromCodePoint(code);
  });

export function parseXml(src: string): XmlEl {
  const root: XmlEl = { tag: '#root', attrs: {}, children: [] };
  const stack: XmlEl[] = [root];
  // Hinter das naechste `mark`. Ohne die Pruefung wird aus „nicht gefunden"
  // (−1) eine Stelle am Anfang, und die Schleife liest die Datei endlos.
  const past = (mark: string, from: number, what: string): number => {
    const at = src.indexOf(mark, from);
    if (at < 0) throw new XmlDamaged(`${what} is never closed`);
    return at + mark.length;
  };
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) { i = past('-->', lt + 4, 'a comment'); continue; }
    if (src.startsWith('<![CDATA[', lt)) { i = past(']]>', lt + 9, 'a CDATA section'); continue; }
    if (src[lt + 1] === '?' || src[lt + 1] === '!') { i = past('>', lt, `<${src[lt + 1]}`); continue; }
    if (src[lt + 1] === '/') {
      i = past('>', lt, 'a tag');
      const name = src.slice(lt + 2, i - 1).trim();
      if (stack.length === 1 || stack[stack.length - 1].tag !== name) throw new XmlDamaged(`</${name}> has no matching start`);
      stack.pop();
      continue;
    }
    // Attributwerte duerfen `>` enthalten; das Ende des Tags liegt ausserhalb von Anfuehrungszeichen.
    let end = lt + 1;
    let q: string | null = null;
    for (; end < src.length; end++) {
      const c = src[end];
      if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break;
    }
    if (end >= src.length) throw new XmlDamaged('a tag is never closed');
    let body = src.slice(lt + 1, end);
    const selfClosing = body.endsWith('/');
    if (selfClosing) body = body.slice(0, -1);
    const tag = /^[^\s/>]*/.exec(body)![0];
    const el: XmlEl = { tag, attrs: {}, children: [] };
    // Ein Attribut schliesst an das vorige an (`y`), davor steht Leerraum.
    // Frei suchend fing der Ausdruck an jedem Zeichen neu an: 100 KB Datenmuell
    // in einem Tag, und die App stand minutenlang.
    const re = /\s+([^\s=<>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
    let rest = tag.length;
    re.lastIndex = rest;
    for (let a; (a = re.exec(body)); rest = re.lastIndex) el.attrs[a[1]] = decode(a[2] ?? a[3]);
    if (!tag || body.slice(rest).trim()) throw new XmlDamaged(`<${tag}> cannot be read`);
    stack[stack.length - 1].children.push(el);
    if (!selfClosing) stack.push(el);
    i = end + 1;
  }
  if (stack.length > 1) throw new XmlDamaged(`<${stack[stack.length - 1].tag}> is never closed`);
  return root;
}

export const kids = (el: XmlEl | undefined, tag: string): XmlEl[] => el?.children.filter((c) => c.tag === tag) ?? [];
export const kid = (el: XmlEl | undefined, tag: string): XmlEl | undefined => el?.children.find((c) => c.tag === tag);

/** Erstes Element mit diesem Tag irgendwo unterhalb. */
export function find(el: XmlEl, tag: string): XmlEl | undefined {
  for (const c of el.children) {
    if (c.tag === tag) return c;
    const d = find(c, tag);
    if (d) return d;
  }
  return undefined;
}
