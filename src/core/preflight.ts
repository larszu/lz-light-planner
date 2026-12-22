// ───────────────────────────────────────────────────────────────────────────
// Vorflug-Prüfung: bevor irgendetwas hängt (Bedarf 142, P4).
//
//   > Checks are done by eye or discovered on site. Named wanted checks:
//   > overlapping DMX addresses in a universe, duplicate channel numbers,
//   > power overload on circuits/dimmers/phases, MISSING REQUIRED FIELDS,
//   > SEMANTIC INCONSISTENCIES SUCH AS LED FIXTURES ON DIMMER CIRCUITS.
//
// Beleg: `jkarp7/showstack#31` (2025-12-27). Die Quelle nennt daneben zwei
// verwandte Klassen stiller Fehlschläge, und beide sind hier zuhause:
// Vectorworks-Auswertungen, die Geräte mit unvollständigem Datensatz
// „quietly omit", und Braceworks, das mit Standardgewichten „produces
// confident, wrong numbers".
//
// ─── DER TEURE TEIL IST NICHT DIE PRÜFUNG, SONDERN DAS SELBSTBEWUSSTSEIN ───
//
// `rigCheck` prüfte Überlappung, doppelte Kanäle und Traglast schon. Was
// fehlte, ist die Frage, WORAUF die Zahlen beruhen: `computePower` summiert
// `f.fixture.wattage || 0`, `trussLoads` summiert `f.fixture.weight || 0`, und
// wo keine Traglast eingetragen ist, gilt ein Standardwert. Eine Traverse, die
// nur deshalb im grünen Bereich liegt, weil drei Geräte ohne Gewicht
// mitfliegen, wurde als „keine Probleme gefunden" gemeldet.
//
// Deshalb hat dieser Bericht ein VIERTES Urteil: nicht nur „bereit",
// „prüfen" und „blockiert", sondern auch „nicht beurteilbar". Ein Plan, dessen
// Last-Zahlen auf fehlenden Angaben beruhen, ist nicht bereit — er ist
// unbeantwortet, und das ist etwas anderes als in Ordnung.
//
// REIN: keine Datei, kein Netz, keine Uhr.
// ───────────────────────────────────────────────────────────────────────────

import { format, sourceText, type Translate } from './text';
import type { PlacedFixture, Truss, FixtureCategory } from '../types';
import { footprint } from './patch';
import { rigCheck, type IssueBasis, type IssueSeverity, type RigIssue } from './rigCheck';
import { DEFAULT_TEMPLATE, type PhaseTemplate } from './powerDistribution';
import {
  DEFAULT_PROTOCOL, PROTOCOL_LABEL, readingsDiverge, universeReading, type DmxProtocol,
} from './universeIdentity';

/**
 * Gerätearten, die NIE an einem Dimmer hängen dürfen.
 *
 * Ein Moving Head oder ein LED-Panel an einem Phasenanschnitt-Dimmer zieht
 * im besten Fall nicht an und im schlechteren raucht das Netzteil. Die Liste
 * ist ABSICHTLICH kurz: sie führt nur, was der Typname eindeutig macht.
 * `wash`, `spot` und `custom` heißen in dieser Bibliothek mal LED und mal
 * konventionell — ein Befund darüber wäre geraten, und eine Prüfliste mit
 * geratenen Zeilen liest beim zweiten Mal niemand mehr.
 */
const ELEKTRONISCH: ReadonlySet<FixtureCategory> = new Set<FixtureCategory>([
  'moving-wash', 'moving-spot', 'moving-beam', 'beam', 'led-panel',
]);

export type PreflightVerdict =
  /** Mindestens ein Fehler. So geht es nicht auf die Traverse. */
  | 'blocked'
  /**
   * Etwas fehlt, worauf die Zahlen beruhen. KEIN „bereit": ein Urteil über
   * eine Last, deren Gewichte niemand kennt, ist keines.
   */
  | 'unknown'
  /** Hinweise und Warnungen, aber alles beruht auf eingetragenen Werten. */
  | 'check'
  /** Nichts gefunden, und die Zahlen stehen auf eigenen Beinen. */
  | 'ready';

export const verdictLabel = (v: PreflightVerdict, t: Translate = sourceText): string => {
  switch (v) {
    case 'blocked': return t('sch.check.blocked', 'Not like this — at least one error');
    case 'unknown': return t('sch.check.unknown', 'Cannot be judged — figures are missing');
    case 'check': return t('sch.check.check', 'Look through');
    case 'ready': return t('sch.check.ready', 'Ready');
  }
};

export const issueBasisLabel = (b: IssueBasis, t: Translate = sourceText): string =>
  (b === 'measured' ? t('sch.check.measured', 'entered') : t('sch.check.assumed', 'assumed'));

export const severityLabel = (s: IssueSeverity, t: Translate = sourceText): string => {
  switch (s) {
    case 'error': return t('sch.check.sevError', 'Error');
    case 'warning': return t('sch.check.sevWarning', 'Warning');
    case 'info': return t('sch.check.sevInfo', 'Note');
  }
};

export interface PreflightReport {
  issues: RigIssue[];
  verdict: PreflightVerdict;
  /** Wie viele Befunde auf Annahmen beruhen. */
  assumed: number;
  counts: Record<IssueSeverity, number>;
}

/**
 * Die zusätzlichen, semantischen Prüfungen.
 *
 * Getrennt von `rigCheck`, damit sich beides einzeln lesen lässt — aber
 * `preflight` unten führt sie zusammen, und der Dialog nimmt NUR das
 * Ergebnis. Zwei Listen, die derselbe Mensch nebeneinander lesen muss, sind
 * eine zu viel.
 */
export function semanticIssues(
  fixtures: readonly PlacedFixture[],
  /**
   * BEDARF 147 — wie die Universe-Zahlen zu lesen sind. Ohne diese Angabe
   * laesst sich nicht sagen, ob „Universe 40000" eine gueltige sACN-Zahl oder
   * eine unmoegliche Art-Net-Port-Address ist.
   */
  protocol: DmxProtocol = DEFAULT_PROTOCOL,
  t: Translate = sourceText,
): RigIssue[] {
  const out: RigIssue[] = [];
  if (fixtures.length === 0) return out;

  // 1) Elektronik am Dimmer. Der Fall, den der Beleg ausdruecklich nennt.
  //    Kein DMX-Fussabdruck heisst in diesem Modell: das Geraet haengt an
  //    einem Dimmerkanal (`core/patch.ts`, `footprint`).
  const amDimmer = fixtures.filter(
    (f) => ELEKTRONISCH.has(f.fixture.category) && footprint(f) === 0,
  );
  if (amDimmer.length > 0) {
    out.push({
      severity: 'error',
      message:
        format(t('rig.onDimmer', '{n} electronic device(s) without a DMX footprint – patched as a dimmer load. A moving head or LED panel on a phase-cut dimmer will not start or gets damaged.'), { n: amDimmer.length }),
      ids: amDimmer.map((f) => f.id),
    });
  }

  // 2) Fehlende Pflichtangaben. „Missing required fields" aus dem Beleg —
  //    und zwar getrennt: ohne Kanal laesst sich das Geraet nicht rufen, ohne
  //    Unit-Nummer nicht finden. Das sind zwei verschiedene Probleme fuer
  //    zwei verschiedene Menschen.
  const ohneKanal = fixtures.filter((f) => f.channel == null);
  if (ohneKanal.length > 0) {
    out.push({
      severity: 'warning',
      message: format(t('rig.noChannel', '{n} fixture(s) without a channel number – cannot be called up at the console'), { n: ohneKanal.length }),
      ids: ohneKanal.map((f) => f.id),
    });
  }
  const ohneUnit = fixtures.filter((f) => !(f.unitNumber ?? '').trim());
  if (ohneUnit.length > 0) {
    out.push({
      severity: 'info',
      message: format(t('rig.noUnit', '{n} fixture(s) without a unit number – hard to identify on the truss'), { n: ohneUnit.length }),
      ids: ohneUnit.map((f) => f.id),
    });
  }

  // 3) BEDARF 147 — Universe-Zahlen, die es im gewaehlten Protokoll nicht
  //    gibt. Eine Adresse, die kein Gateway einstellen kann, faellt sonst
  //    erst am Aufbau auf — und dann sucht jemand den Fehler bei der Leuchte.
  const unmoeglich = new Map<number, string[]>();
  for (const f of fixtures) {
    if (f.universe === undefined) continue;
    const r = universeReading(f.universe, protocol, t);
    if (!r.problem) continue;
    const liste = unmoeglich.get(f.universe) ?? [];
    liste.push(f.id);
    unmoeglich.set(f.universe, liste);
  }
  for (const [wert, ids] of [...unmoeglich].sort((a, b) => a[0] - b[0])) {
    out.push({
      severity: 'error',
      message: format(t('rig.universeImpossible', 'Universe {n} does not exist in {protocol}: {why}'), { n: wert, protocol: PROTOCOL_LABEL[protocol], why: universeReading(wert, protocol, t).problem ?? '' }),
      ids,
    });
  }

  // 4) BEDARF 147 — der Punkt, an dem die beiden Lesarten auseinanderlaufen.
  //    Bis 15 heisst „Universe 3" hier wie dort dasselbe Feld am Geraet; ab 16
  //    ist Art-Net 16 die Sub-Net 1 / Universe 0, und wer am Node „Universe
  //    16" sucht, findet das Feld nicht (es hat vier Bit). Nur DORT ist der
  //    Hinweis etwas wert — ein Blatt, das bei jeder Zahl warnt, wird nicht
  //    gelesen.
  const auseinander = [...new Set(
    fixtures.map((f) => f.universe).filter((u): u is number => u !== undefined && readingsDiverge(u)),
  )].sort((a, b) => a - b);
  if (auseinander.length > 0) {
    out.push({
      severity: 'info',
      message: format(t('rig.universeDiverge', 'Universe {list}: from 16 on Art-Net and sACN read differently — at the Art-Net node, Net and Sub-Net are no longer 0 there.'), { list: auseinander.join(', ') }),
      ids: fixtures
        .filter((f) => f.universe !== undefined && auseinander.includes(f.universe))
        .map((f) => f.id),
    });
  }

  return out;
}

/**
 * Der Vorflug-Bericht: alles an einer Stelle, mit einem Urteil.
 *
 * Das Urteil ist die Engstelle. `unknown` steht VOR `check` und `ready`:
 * sobald ein Befund auf Annahmen beruht, ist der Plan nicht beurteilbar, und
 * zwar auch dann, wenn sonst nichts gefunden wurde. Genau der Fall — nichts
 * gefunden, weil die fehlenden Werte als Null durchgingen — ist der, den der
 * Beleg als „confident, wrong numbers" beschreibt.
 */
export function preflight(
  fixtures: readonly PlacedFixture[],
  trusses: readonly Truss[] = [],
  protocol: DmxProtocol = DEFAULT_PROTOCOL,
  /**
   * BEDARF 141 — welche Phasen der Anschluss fuehrt. Ohne die Angabe bliebe
   * die Stromlast die ausgeglichene Annahme, und der Bericht meldete eine
   * Phase als frei, die in Wahrheit die schwerste ist.
   */
  template: PhaseTemplate = DEFAULT_TEMPLATE,
  t: Translate = sourceText,
): PreflightReport {
  const issues = [
    ...rigCheck([...fixtures], [...trusses], template, t),
    ...semanticIssues(fixtures, protocol, t),
  ];
  const rank: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity]);

  const counts: Record<IssueSeverity, number> = { error: 0, warning: 0, info: 0 };
  for (const i of issues) counts[i.severity] += 1;
  const assumed = issues.filter((i) => i.basis === 'assumed').length;

  const verdict: PreflightVerdict =
    counts.error > 0 ? 'blocked'
      : assumed > 0 ? 'unknown'
        : issues.length > 0 ? 'check'
          : 'ready';

  return { issues, verdict, assumed, counts };
}

export const preflightHeaders = (t: Translate = sourceText): string[] =>
  [t('doc.severity', 'Severity'), t('doc.basis', 'Basis'), t('doc.finding', 'Finding'), t('doc.affected', 'Affected')];

/** Was in der Spalte steht, wo kein Gerät betroffen ist. */
export const NO_TARGET = '—';

/**
 * Der Bericht als Tabelle.
 *
 * Die Spalte „Grundlage" steht VOR dem Befund, nicht dahinter: wer die Liste
 * überfliegt, soll sehen, welche Zeilen auf eingetragenen Werten beruhen,
 * bevor er den Text liest.
 */
export function preflightTable(
  report: PreflightReport,
  t: Translate = sourceText,
): { header: string[]; rows: (string | number)[][] } {
  return {
    header: preflightHeaders(t),
    rows: report.issues.map((i) => [
      severityLabel(i.severity, t),
      issueBasisLabel(i.basis ?? 'measured', t),
      i.message,
      i.ids?.length ? String(i.ids.length) : NO_TARGET,
    ]),
  };
}
