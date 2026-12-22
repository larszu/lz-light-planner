// Rig validation — the "check your plot for common mistakes" pass that tools
// like Lightwright run: overlapping DMX, duplicate channels, un-patched movers,
// overloaded trusses and an electrical-load sanity check. Pure data in, a flat
// list of issues out (sorted worst-first) for a report panel.
import { format, sourceText, type Translate } from './text';
import type { PlacedFixture, Truss } from '../types';
import {
  findPatchConflicts, footprint, footprintOrNull, modeOf, computePower, trussLoads,
  DEFAULT_TRUSS_CAPACITY, UNIVERSE_SIZE,
} from './patch';
import {
  CIRCUIT_AMPS, DEFAULT_TEMPLATE, PHASE_LABEL, distributionFor, type PhaseTemplate,
} from './powerDistribution';

export type IssueSeverity = 'error' | 'warning' | 'info';

/**
 * Worauf ein Befund beruht (Bedarf 142).
 *
 *   > Braceworks with default weights 'produces confident, wrong numbers'.
 *
 * Das ist keine fremde Beobachtung: die Traglast-Pruefung hier rechnet mit
 * `f.fixture.weight || 0` und mit einer Standard-Traglast, wo keine
 * eingetragen ist. Eine Traverse als „sicher" zu melden, weil die unbekannten
 * Gewichte als Null in die Summe gingen, ist genau dieselbe Zahl mit
 * demselben Selbstbewusstsein.
 *
 * Deshalb traegt jeder Befund, der auf Annahmen beruht, `basis: 'assumed'` —
 * und der Vorflug-Bericht (`core/preflight.ts`) faellt daraufhin kein Urteil,
 * sondern sagt, dass er keines faellen kann.
 */
export type IssueBasis = 'measured' | 'assumed';

export interface RigIssue {
  severity: IssueSeverity;
  message: string;
  ids?: string[]; // affected fixture ids (for highlighting later)
  /** Fehlt = 'measured'. Nur wer annimmt, sagt es. */
  basis?: IssueBasis;
}

const RANK: Record<IssueSeverity, number> = { error: 0, warning: 1, info: 2 };

export function rigCheck(
  fixtures: PlacedFixture[],
  trusses: Truss[] = [],
  /**
   * BEDARF 141 — welche Phasen der Anschluss fuehrt. Ohne diese Angabe laesst
   * sich nicht sagen, wie sich die Kreise verteilen, und die Stromlast bliebe
   * die ausgeglichene Annahme, die sie bisher war.
   */
  template: PhaseTemplate = DEFAULT_TEMPLATE,
  t: Translate = sourceText,
): RigIssue[] {
  const issues: RigIssue[] = [];
  if (fixtures.length === 0) return issues;

  // BEDARF 142 — worauf die Last-Zahlen unten beruhen. Ein Geraet ohne
  // eingetragenes Gewicht geht als NULL in die Summe (`f.fixture.weight || 0`),
  // eines ohne Leistung ebenso. Wer das nicht weiss, liest eine Zahl, die
  // kleiner ist als die Wirklichkeit — und ausgerechnet bei der Traglast ist
  // das die gefaehrliche Richtung.
  const ohneGewicht = fixtures.filter((f) => !(f.fixture.weight > 0));
  const ohneLeistung = fixtures.filter((f) => !(f.fixture.wattage > 0));
  const traglastGeraten = trusses.some((x) => !(x.capacity && x.capacity > 0));
  const lastBasis: IssueBasis =
    (ohneGewicht.length > 0 || traglastGeraten) ? 'assumed' : 'measured';
  const stromBasis: IssueBasis = ohneLeistung.length > 0 ? 'assumed' : 'measured';

  // 1) Overlapping DMX addresses (same universe, ranges intersect).
  const conflicts = findPatchConflicts(fixtures);
  if (conflicts.size > 0) {
    issues.push({ severity: 'error', message: format(t('rig.overlap', '{n} fixture(s) with overlapping DMX addresses'), { n: conflicts.size }), ids: [...conflicts] });
  }

  // 2) Duplicate channel numbers.
  const byChannel = new Map<number, string[]>();
  for (const f of fixtures) if (f.channel != null) {
    const arr = byChannel.get(f.channel) ?? []; arr.push(f.id); byChannel.set(f.channel, arr);
  }
  const dupChannels = [...byChannel.entries()].filter(([, ids]) => ids.length > 1);
  if (dupChannels.length > 0) {
    const ids = dupChannels.flatMap(([, i]) => i);
    issues.push({ severity: 'warning', message: format(t('rig.dupChannel', '{n} duplicate channel number(s) ({list})'), { n: dupChannels.length, list: dupChannels.map(([c]) => c).join(', ') }), ids });
  }

  // 2b) Geräte mit mehreren Modi, von denen keiner feststeht.
  //
  // WARUM DAS EIN FEHLER IST UND KEINE WARNUNG. Der Fußabdruck ist damit
  // UNBEKANNT, und unbekannt ist nicht null: `autoPatch` vergibt keine
  // Adresse (richtig — es weiß ja nicht, wie viele Kanäle zu reservieren
  // wären), aber ohne diese Zeile fiele die Leuchte auch durch die
  // „ungepatcht"-Prüfung unten, denn die fragt `footprint(f) > 0`. Eine
  // Leuchte, die im Plan steht, keine Adresse hat und dafür auch nicht
  // beanstandet wird, fehlt am Pult — und zwar wortlos.
  const ohneModus = fixtures.filter((f) => footprintOrNull(f) === null);
  if (ohneModus.length > 0) {
    issues.push({
      severity: 'error',
      message: format(t('rig.noMode', '{n} fixture(s) without a chosen DMX mode – their footprint is unknown, they get no address'), { n: ohneModus.length }),
      ids: ohneModus.map((f) => f.id),
    });
  }

  // 2c) Modi, deren Kanalzahl geschätzt ist.
  //
  // Eine Kanalzahl ist eine Behauptung über ein fremdes Gerät. Ist sie
  // geschätzt, verschiebt sie im Zweifel JEDE Folgeadresse im Rig — deshalb
  // steht sie hier und nicht in einer Fußnote. `basis: 'assumed'` sagt dem
  // Vorflug-Bericht, dass er über den Patch kein Urteil fällen kann.
  //
  // Die 47 Katalog-Leuchten tragen ihre Kanalzahl noch als blanke Zahl in
  // `dmxChannels`; `modesOf()` macht daraus einen Modus `estimated`. Diese
  // Meldung ist also anfangs die Regel und nicht die Ausnahme — sie
  // verschwindet Gerät für Gerät, sobald jemand den Modus am Gerät abliest
  // oder aus dem Pult-Patch übernimmt (Task #111).
  const geschaetzt = fixtures.filter((f) => modeOf(f)?.origin === 'estimated');
  if (geschaetzt.length > 0) {
    issues.push({
      severity: 'warning',
      message: format(t('rig.estimatedMode', '{n} fixture(s) with an estimated channel count – the patch is only right if the estimate is'), { n: geschaetzt.length }),
      ids: geschaetzt.map((f) => f.id),
      basis: 'assumed',
    });
  }

  // 3a) Profile, die nicht in ein Universe passen. Vor der allgemeinen
  //     „ohne Patch-Adresse"-Warnung, weil sie deren Grund NENNT: `autoPatch`
  //     vergibt für sie mit Absicht nichts, und ohne diese Zeile stünde die
  //     Leuchte nur unter „ungepatcht" und niemand wüsste, warum sie es
  //     bleibt, egal wie oft man auf Auto-Patch drückt.
  const ueberUniverse = fixtures.filter((f) => footprint(f) > UNIVERSE_SIZE);
  if (ueberUniverse.length > 0) {
    issues.push({
      severity: 'error',
      message: format(t('rig.overUniverse', '{n} fixture(s) take more than {max} channels and fit into no universe – they have to be split over several by hand'), { n: ueberUniverse.length, max: UNIVERSE_SIZE }),
      ids: ueberUniverse.map((f) => f.id),
    });
  }

  // 3) DMX fixtures (footprint > 0) without an assigned address.
  const ueberUniverseIds = new Set(ueberUniverse.map((f) => f.id));
  const unpatched = fixtures.filter(
    (f) => footprint(f) > 0 && !ueberUniverseIds.has(f.id) && (f.universe == null || f.dmxAddress == null),
  );
  if (unpatched.length > 0) {
    issues.push({ severity: 'warning', message: format(t('rig.unpatched', '{n} DMX fixture(s) without a patch address'), { n: unpatched.length }), ids: unpatched.map((f) => f.id) });
  }

  // 4) Truss overload.
  const { perTruss } = trussLoads(fixtures, trusses, t);
  for (const last of perTruss) {
    if (last.overloaded) {
      issues.push({ severity: 'error', message: format(t('rig.trussOver', '{truss}: {kg} kg exceeds the load limit ({max} kg)'), { truss: last.label, kg: last.weightKg.toFixed(1), max: last.capacityKg }), basis: lastBasis });
    } else if (last.utilization >= 0.8 && last.fixtureCount > 0) {
      issues.push({ severity: 'warning', message: format(t('rig.trussNear', '{truss}: {percent} % of the load limit ({kg}/{max} kg)'), { truss: last.label, percent: Math.round(last.utilization * 100), kg: last.weightKg.toFixed(1), max: last.capacityKg }), basis: lastBasis });
    }
  }
  if (trusses.length === 0 && fixtures.length > 0) {
    issues.push({ severity: 'info', message: t('rig.noTruss', 'No truss defined – the rigging load is not checked') });
  } else if (traglastGeraten) {
    issues.push({ severity: 'info', message: format(t('rig.capacityAssumed', 'Load limit partly unknown – {kg} kg per truss assumed'), { kg: DEFAULT_TRUSS_CAPACITY }), basis: 'assumed' });
  }

  // BEDARF 142 — was in der Summe FEHLT, und zwar als Warnung und nicht als
  // Fussnote: eine Traverse, die nur deshalb im gruenen Bereich liegt, weil
  // drei Geraete ohne Gewicht mitfliegen, ist nicht im gruenen Bereich.
  if (ohneGewicht.length > 0) {
    issues.push({
      severity: 'warning',
      message: format(t('rig.noWeight', '{n} fixture(s) without a weight – they count as 0 kg towards the load'), { n: ohneGewicht.length }),
      ids: ohneGewicht.map((f) => f.id),
      basis: 'assumed',
    });
  }
  if (ohneLeistung.length > 0) {
    issues.push({
      severity: 'warning',
      message: format(t('rig.noWattage', '{n} fixture(s) without a wattage – they count as 0 W towards the power load'), { n: ohneLeistung.length }),
      ids: ohneLeistung.map((f) => f.id),
      basis: 'assumed',
    });
  }

  // 5) Electrical-load sanity (single-phase headroom).
  const power = computePower(fixtures);
  if (power.amps1ph > 16) {
    issues.push({ severity: 'info', message: format(t('rig.totalLoad', 'Total load {amps} A – spread it over at least {n} circuits (16 A)'), { amps: power.amps1ph.toFixed(1), n: power.circuits16A }), basis: stromBasis });
  }

  // 6) BEDARF 141 — die Last je Phase, gerechnet statt angenommen.
  //
  //    `power.ampsPerPhase` ist `totalWatts / (3 * 230)` — die Last einer
  //    AUSGEGLICHENEN Anlage, also des Zustands, den niemand hat. Kreise
  //    haengen an Steckplaetzen, Steckplaetze an Phasen, und den Automaten
  //    wirft die schwerste Phase und nicht der Durchschnitt. Die angenommene
  //    Zahl ist deshalb systematisch zu klein.
  const verteilung = distributionFor(fixtures, template);
  const spitze = verteilung.peak;
  if (spitze && spitze.amps > CIRCUIT_AMPS) {
    issues.push({
      severity: 'warning',
      message: format(t('rig.phaseOver', '{phase} carries {amps} A ({n} circuit(s)) – above {max} A per phase'), { phase: PHASE_LABEL[spitze.phase], amps: spitze.amps.toFixed(1), n: spitze.circuits, max: CIRCUIT_AMPS }),
      basis: stromBasis,
    });
  }
  // Und der Betrag, um den der Plan zu gut aussah — aber nur, wenn er eine
  // Entscheidung aendern koennte.
  //
  // DIE SCHWELLE IST EIN GANZER KREIS, kein erfundener Prozentsatz. Ein
  // Einzelgeraet auf einer von drei Phasen ist rechnerisch „zu 100 %
  // unausgeglichen" und interessiert niemanden: beide Zahlen liegen unter
  // jedem Automaten. Erst wenn die Annahme mehr als einen vollen 16-A-Kreis
  // verschweigt, spezifiziert jemand daraufhin einen zu kleinen Anschluss.
  //
  // Auf dem Last-Blatt steht der Betrag TROTZDEM immer — dort sieht man
  // absichtlich nach. Hier unterbricht er, und was unterbricht, muss es wert
  // sein: eine Liste, die bei jedem Plan meckert, liest beim zweiten Mal
  // niemand mehr.
  if (verteilung.understatedAmps >= CIRCUIT_AMPS) {
    issues.push({
      severity: 'info',
      message: format(t('rig.phaseUneven', 'Unevenly spread: the heaviest phase carries {more} A more than the balanced assumption ({assumed} A) – difference between heaviest and lightest phase {gap} A'), { more: verteilung.understatedAmps.toFixed(1), assumed: verteilung.assumedAmpsPerPhase.toFixed(1), gap: verteilung.imbalanceAmps.toFixed(1) }),
      basis: stromBasis,
    });
  }
  // Ein einzelnes Geraet, das groesser ist als das Kreis-Budget, bekommt von
  // `circuitBreakdown` einen eigenen Kreis — und der liegt dann UEBER dem
  // Budget, weil ein Geraet sich nicht teilen laesst. Das faellt sonst
  // niemandem auf: die Kreis-Zahl stimmt ja.
  const zuGross = verteilung.assignments.filter((a) => a.overloaded);
  if (zuGross.length > 0) {
    issues.push({
      severity: 'error',
      message: format(t('rig.circuitOver', '{n} circuit(s) above {max} A ({list}) – a device does not fit into a 16 A circuit'), { n: zuGross.length, max: CIRCUIT_AMPS, list: zuGross.map((a) => `${a.distro}-${a.outlet}: ${a.amps.toFixed(1)} A`).join(', ') }),
      basis: stromBasis,
    });
  }

  return issues.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

export function issueCounts(issues: RigIssue[]): { errors: number; warnings: number; infos: number } {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    infos: issues.filter((i) => i.severity === 'info').length,
  };
}
