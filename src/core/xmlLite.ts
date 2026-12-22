// Ein kleiner XML-Leser fuer wohlgeformte Beschreibungsdateien (GDTF). Er
// liefert Elemente mit Attributen; Text, Kommentare, CDATA und Verarbeitungs-
// anweisungen werden uebersprungen. Kein DOMParser, damit dieselbe Deutung im
// Browser und in den Node-Pruefungen laeuft.
//
// Eine abgeschnittene Datei ist ein Fehler (`XmlCutOff`), kein halbes Ergebnis:
// sonst fehlten die hinteren Modi eines Geraets, ohne dass es jemand erfaehrt.

export interface XmlEl {
  tag: string;
  attrs: Record<string, string>;
  children: XmlEl[];
}

/** Die Datei hoert mitten in einem Kommentar, einem Tag oder einem Element auf. */
export class XmlCutOff extends Error {
  constructor(what: string) { super(`XML is cut off: ${what} is never closed`); this.name = 'XmlCutOff'; }
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });

export function parseXml(src: string): XmlEl {
  const root: XmlEl = { tag: '#root', attrs: {}, children: [] };
  const stack: XmlEl[] = [root];
  // Hinter das naechste `mark`. Ohne die Pruefung wird aus „nicht gefunden"
  // (−1) eine Stelle am Anfang, und die Schleife liest die Datei endlos.
  const past = (mark: string, from: number, what: string): number => {
    const at = src.indexOf(mark, from);
    if (at < 0) throw new XmlCutOff(what);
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
      if (stack.length > 1) stack.pop();
      continue;
    }
    // Attributwerte duerfen `>` enthalten; das Ende des Tags liegt ausserhalb von Anfuehrungszeichen.
    let end = lt + 1;
    let q: string | null = null;
    for (; end < src.length; end++) {
      const c = src[end];
      if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break;
    }
    if (end >= src.length) throw new XmlCutOff('a tag');
    let body = src.slice(lt + 1, end);
    const selfClosing = body.endsWith('/');
    if (selfClosing) body = body.slice(0, -1);
    const m = /^([^\s/>]+)/.exec(body);
    const el: XmlEl = { tag: m ? m[1] : '', attrs: {}, children: [] };
    const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    while ((a = re.exec(body))) el.attrs[a[1]] = decode(a[3] ?? a[4] ?? '');
    stack[stack.length - 1].children.push(el);
    if (!selfClosing) stack.push(el);
    i = end + 1;
  }
  if (stack.length > 1) throw new XmlCutOff(`<${stack[stack.length - 1].tag}>`);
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
