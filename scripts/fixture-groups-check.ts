// ───────────────────────────────────────────────────────────────────────────
// Gruppen, die die Übergabe überleben (Bedarf 139, P4).
// Lauf: `npm run groups:check`
//
//   > MVR carries no fixture groups. Users 'manually recreate complex grouping
//   > structures in each system they use'. […] it 'would significantly speed
//   > up the process of getting a console or a media server up and running
//   > quicker if you have a lot of complex groups on a rig'.
//
// Beleg: `mvrdevelopment/spec#295` (offen, 2026-01-13); der Spezifikationstext
// bestätigt, dass MVR keine Gruppen-Entität kennt.
//
// WAS HIER GEPRÜFT WIRD, und warum jede Zeile davon nötig ist:
//
//  1. EINE GRUPPE HAT EINEN NAMEN, UND ZWAR EINEN LESBAREN. „Gruppe 3" ist
//     keiner. Wo keiner gesetzt ist, steht ein benanntes „ohne Namen" — nicht
//     eine leere Zelle, die sich liest, als sei das Feld vergessen worden.
//
//  2. EIN GELÖSCHTES MITGLIED VERSCHWINDET NICHT STILL. Eine Gruppe, die von
//     acht auf sechs schrumpft, ohne dass es jemand sagt, ist am Pult ein
//     Rätsel — und derselbe Fehler, den `staleNotes` bei den Notizen
//     verhindert.
//
//  3. DAS BLATT IST DAS, WAS JEMAND ABTIPPT. Kanal UND Unit in jeder Zeile,
//     die Gruppe in JEDER Zeile (nicht als Überschrift), feste Reihenfolge.
//     Eine leere Gruppe steht trotzdem drauf: sonst sähe das Blatt so aus, als
//     gäbe es sie nicht.
//
//  4. DIE AUSLASSUNGEN SIND BERECHNET, NICHT AUFGEZÄHLT. Vorher nannte der
//     Dialog genau eine — die Traversen —, weil die einmal jemand bemerkt
//     hatte. Eine Liste vom Kenntnisstand ihres Autors lässt die nächste
//     Auslassung wieder durch.
//
//  5. WAS ABSICHT IST, LIEST SICH NICHT WIE EIN MANGEL. Die Notizen bleiben
//     nach Bedarf 71 bewusst im eigenen Projekt; die Meldung sagt das.
//
//  6. DER WEG IST VERDRAHTET. Die Punkte 1-5 können alle stimmen und trotzdem
//     nie etwas zu tun bekommen — die Form, die diese Repos mehrfach
//     hervorgebracht haben: gebaut, begründet, unerreichbar.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  groupHeaders, NO_VALUE, unnamedGroup, groupLabel as groupLabelVon, groupTable as groupTableVon,
  mvrOmissions, resolveGroups as resolveGroupsVon
} from '../src/core/fixtureGroups.ts';
import { buildSceneDescription } from '../src/core/mvrExport.ts';
import { universeReading as universeReadingVon } from '../src/core/universeIdentity.ts';
import { de } from '../src/i18n/de.ts';
import type { FixtureGroup, PlacedFixture, Truss } from '../src/types.ts';
import { aufDeutsch, tDe } from './deutsch.ts';

// Der Wortlaut wird an der deutschen Fassung geprueft (#201).
const GROUP_HEADERS = groupHeaders(tDe);
const UNNAMED_GROUP = unnamedGroup(tDe);
const groupLabel = aufDeutsch(groupLabelVon, 1);
const groupTable = aufDeutsch(groupTableVon, 1);
const resolveGroups = aufDeutsch(resolveGroupsVon, 3);
const universeReading = aufDeutsch(universeReadingVon, 2);

const lies = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Der deutsche Satz zu einer Auslassung. Die Suite-Kopie setzt `dlg.` vor den Schluessel. */
const satz = (kind: string): string =>
  Object.entries(de).find(([k]) => k.endsWith(`sch.exp.omitNote.${kind}`))?.[1] ?? '';

/**
 * Quelltext OHNE Kommentare.
 *
 * Wer eine abgeschaffte Bauform verbietet, muss sie in der Begruendung
 * zitieren duerfen — sonst steht im Code kein Wort mehr darueber, warum sie
 * weg ist. Eine Pruefung ueber den ganzen Text verbietet ausgerechnet die
 * Erklaerung mit. Also erst die Kommentare weg, dann pruefen.
 */
const ohneKommentare = (rel: string): string =>
  lies(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');

const lampe = (
  id: string,
  name: string,
  channel?: number,
  unitNumber?: string,
  extra: Partial<PlacedFixture> = {},
): PlacedFixture => ({
  id,
  fixture: {
    id: `t-${name}`, name, manufacturer: 'ETC', category: 'spot',
    wattage: 750, lumens: 10000, beamAngle: 26, fieldAngle: 36,
    beamShape: 'round', beamRatioWH: 1, lensType: 'ellipsoidal',
    colorTemp: 3200, weight: 8, mountType: 'clamp',
  },
  x: 0, y: 0, mountingHeight: 6, aimX: 0, aimY: 0, bodyRotation: 0, dimming: 100,
  channel, unitNumber,
  ...extra,
} as PlacedFixture);

const rig: PlacedFixture[] = [
  lampe('f1', 'Source Four 26', 3, '1'),
  lampe('f2', 'Source Four 26', 1, '2'),
  lampe('f3', 'Fresnel 2kW', 7, '3', { gelFilterIds: ['l201'] }),
  lampe('f4', 'Fresnel 2kW', undefined, undefined, { purpose: 'Frontlicht Bühne' }),
];
const traversen: Truss[] = [
  { id: 't1', label: 'Traverse 1' } as Truss,
];

// ─── 1. Ein Name, und zwar ein lesbarer ────────────────────────────────────
{
  assert.equal(groupLabel({ id: 'g', label: 'Front warm', fixtureIds: [] }), 'Front warm');
  // Leer und nur-Leerzeichen ergeben denselben benannten Ausweg.
  assert.equal(groupLabel({ id: 'g', label: '', fixtureIds: [] }), UNNAMED_GROUP);
  assert.equal(groupLabel({ id: 'g', label: '   ', fixtureIds: [] }), UNNAMED_GROUP);
  assert.notEqual(UNNAMED_GROUP, '', 'ein leerer Ausweg ist kein Ausweg');

  // Und es gibt einen Weg, ihn zu setzen. Bis zu diesem Bedarf hiessen
  // Gruppen „Gruppe 3" und liessen sich nirgends umbenennen.
  const app = lies('../src/App.tsx');
  assert.match(app, /handleRenameGroup/, 'kein Umbenennen im Wirt');
  assert.match(app, /onRenameGroup=\{handleRenameGroup\}/, 'das Umbenennen erreicht den Dialog nicht');
  const dialog = lies('../src/components/ScheduleDialog.tsx');
  assert.match(dialog, /onRenameGroup\(g\.id, e\.target\.value\)/, 'kein Eingabefeld fuer den Namen');
}

// ─── 2. Ein geloeschtes Mitglied verschwindet nicht still ──────────────────
{
  const gruppen: FixtureGroup[] = [
    { id: 'g1', label: 'Front warm', fixtureIds: ['f1', 'f2', 'weg'] },
  ];
  const [g] = resolveGroups(gruppen, rig);
  assert.equal(g.members.length, 2);
  assert.deepEqual(g.missing, ['weg'], 'das geloeschte Mitglied wurde stillschweigend geschluckt');

  // Und es steht auch in der Oberflaeche.
  const dialog = lies('../src/components/ScheduleDialog.tsx');
  assert.match(dialog, /g\.missing\.length > 0/, 'die Oberflaeche zeigt geloeschte Mitglieder nicht');
}

// ─── 3. Das Blatt ist das, was jemand abtippt ──────────────────────────────
{
  const gruppen: FixtureGroup[] = [
    { id: 'g1', label: 'Front warm', fixtureIds: ['f1', 'f2'] },
    { id: 'g2', label: '', fixtureIds: ['f4'] },
    { id: 'g3', label: 'Leer', fixtureIds: [] },
  ];
  const aufgeloest = resolveGroups(gruppen, rig, (id) => (id === 'f1' ? 'Traverse 1' : undefined));

  // Kanal UND Unit: das Pult kennt den Kanal, der Aufbau die Unit-Nummer.
  assert.deepEqual([...GROUP_HEADERS], ['Gruppe', 'Kanal', 'Unit', 'Typ', 'Position']);

  // Feste Reihenfolge nach Kanal — dieselbe wie die Geraeteliste, damit beide
  // Blaetter nebeneinander lesbar bleiben. f2 hat Kanal 1, f1 Kanal 3.
  assert.deepEqual(aufgeloest[0].members.map((m) => m.fixtureId), ['f2', 'f1']);

  const tb = groupTable(aufgeloest);
  // Die Gruppe steht in JEDER Zeile, nicht als Ueberschrift: sonst geht die
  // Zuordnung beim Sortieren oder Einfuegen in eine Tabelle verloren.
  assert.equal(tb.rows.filter((r) => r[0] === 'Front warm').length, 2);
  assert.equal(tb.rows.find((r) => r[1] === 3)?.[4], 'Traverse 1');

  // Ohne Kanal steht ein Strich, keine leere Zelle und keine 0.
  const ohneKanal = tb.rows.find((r) => r[0] === UNNAMED_GROUP);
  assert.ok(ohneKanal, 'die namenlose Gruppe fehlt auf dem Blatt');
  assert.equal(ohneKanal[1], NO_VALUE);
  assert.equal(ohneKanal[2], NO_VALUE);

  // Eine leere Gruppe steht trotzdem drauf.
  assert.ok(tb.rows.some((r) => r[0] === 'Leer'), 'die leere Gruppe fehlt auf dem Blatt');

  // Zweimal dasselbe ergibt dasselbe Blatt.
  assert.deepEqual(groupTable(resolveGroups(gruppen, rig)).rows, groupTable(resolveGroups(gruppen, rig)).rows);
}

// ─── 4. Die Auslassungen sind berechnet ────────────────────────────────────
{
  const gruppen: FixtureGroup[] = [{ id: 'g1', label: 'Front', fixtureIds: ['f1'] }];
  const o = mvrOmissions(rig, traversen, gruppen, 2);
  const nach = (k: string) => o.find((x) => x.kind === k);

  assert.equal(nach('trusses')?.count, 1);
  assert.equal(nach('groups')?.count, 1);
  assert.equal(nach('gels')?.count, 1, 'die Folie an f3 wurde nicht gezaehlt');
  // Der Zweck geht seit 1.1 als `<Function>` mit; der Satz „hat in MVR kein
  // Feld" war falsch (mvr-spec.md, Tabelle 26).
  assert.ok(!o.some((x) => (x.kind as string) === 'purposes'), 'der Zweck steht in der Datei und gilt als ausgelassen');
  assert.equal(nach('notes')?.count, 2);

  // Kein Fall ohne Anlass: was nicht vorkommt, steht nicht da.
  const leer = mvrOmissions([], [], [], 0);
  assert.deepEqual(leer, [], 'eine Auslassung ohne Anlass wurde behauptet');

  // Gedreht heisst: anders als die Grundstellung. 360 Grad sind keine Drehung.
  const mit = (feld: Partial<PlacedFixture>, kind: string) =>
    mvrOmissions([{ ...rig[0], ...feld }], [], []).find((x) => x.kind === kind)?.count;
  for (const [grad, soll] of [[0, undefined], [360, undefined], [37, 1], [-90, 1]] as const) {
    assert.equal(mit({ bodyRotation: grad }, 'rotations'), soll, `Gehaeusedrehung ${grad}`);
  }
  // Beim Moving Head ist die Drehung die Lage des Fusses, und die steht drin.
  assert.equal(mit({ bodyRotation: 37, fixture: { ...rig[0].fixture, category: 'moving-spot' } }, 'rotations'), undefined, 'gedrehter Moving Head');
  // Gezaehlt werden Typen, nicht Lampen: beigelegt ist keine einzige GDTF-Datei.
  assert.equal(mvrOmissions([rig[0], rig[0]], [], []).find((x) => x.kind === 'gdtf')?.count, 1, 'Typen ohne GDTF-Datei');
  // Gezaehlt wird, wessen Unit-Nummer in der Datei anders lautet als im Plan.
  for (const [unit, soll] of [
    [undefined, undefined], ['', undefined], [' 12 ', undefined], ['F1', 1], ['12a', 1], ['1-5', 1], ['Links', 1], ['007', 1],
  ] as const) assert.equal(mit({ unitNumber: unit }, 'units'), soll, `Unit-Nummer ${JSON.stringify(unit)}`);

  // Jede Lampe steht in genau einer Zeile. „Ohne DMX-Adresse" zaehlt auch, wer
  // nur die Haelfte eingetragen hat. Wer eine eingetragen hat, die nicht in die
  // Datei passt, liest das nicht: ein Art-Net-Plan liegt mit Recht auf Universe
  // 0 und zeigt im selben Fenster die Adresse 0:0:0.5.
  const adressen: Array<[number | undefined, number | undefined, string | null]> = [
    [undefined, undefined, 'addresses'], [2, undefined, 'addresses'], [undefined, 7, 'addresses'], [0, undefined, 'addresses'],
    [1, 600, 'badAddresses'], [0, 5, 'badAddresses'], [1, 1.5, 'badAddresses'], [64000, 1, 'badAddresses'],
    [2, 7, null], [63999, 512, null],
  ];
  for (const [universe, dmxAddress, soll] of adressen) for (const kind of ['addresses', 'badAddresses']) {
    assert.equal(mit({ universe, dmxAddress }, kind), kind === soll ? 1 : undefined, `Universe ${universe}, Adresse ${dmxAddress}: ${kind}`);
  }
  assert.equal(universeReading(0, 'artnet').problem, null, 'Universe 0 ist in Art-Net erlaubt; sonst braucht es die eigene Zeile nicht');
  // Ohne Kanal, oder mit einem, der nicht passt, bekommt die Lampe eine Nummer.
  // Kanal 0 ist eingetragen.
  const kanaele: Array<[number | undefined, string | null]> = [
    [undefined, 'channels'], [1.5, 'badChannels'], [-3, 'badChannels'], [1e9, 'badChannels'], [0, null], [12, null], [999999999, null],
  ];
  for (const [channel, soll] of kanaele) for (const kind of ['channels', 'badChannels']) {
    assert.equal(mit({ channel }, kind), kind === soll ? 1 : undefined, `Kanal ${channel}: ${kind}`);
  }
  assert.equal(nach('addresses')?.count, 4);
  assert.equal(nach('channels')?.count, 1, 'f4 hat keinen Kanal');
  // Gezaehlt wird, was in der Datei steht, und nicht nach einer zweiten Regel.
  const alle = [
    ...adressen.map(([universe, dmxAddress], i) => ({ ...rig[0], id: `a${i}`, universe, dmxAddress })),
    ...kanaele.map(([channel], i) => ({ ...rig[0], id: `k${i}`, channel })),
  ];
  const zahl = (...arten: string[]) => mvrOmissions(alle, [], []).filter((x) => arten.includes(x.kind)).reduce((s, x) => s + x.count, 0);
  const eintraege = buildSceneDescription(alle, [], 'Show').match(/<Fixture [\s\S]*?<\/Fixture>/g)!;
  assert.equal(eintraege.filter((x) => !x.includes('<Address ')).length, zahl('addresses', 'badAddresses'));
  assert.equal(eintraege.filter((x, i) => !x.includes(`<FixtureID>${alle[i].channel}<`)).length, zahl('channels', 'badChannels'));

  // Der Rat passt zum Fall: „trag eine ein" liest nur, wer keine hat, und
  // niemand wird auf Universe 1 geschickt, der auf 0 liegt.
  assert.match(satz('addresses'), /Trage Universe und Adresse ein/);
  assert.match(satz('addresses'), /Adresse des Dimmers/);
  assert.doesNotMatch(satz('badAddresses'), /Trage/);
  assert.match(satz('badAddresses'), /Universe 0 gibt es in Art-Net, aber nicht in MVR/);
  assert.match(satz('channels'), /beim nächsten Export können es andere sein/);

  // Jede Meldung sagt etwas, und zwar mehr als ein Wort.
  for (const kind of [...o.map((x) => x.kind), 'badAddresses', 'badChannels', 'rotations', 'units']) assert.ok(satz(kind).length > 30, `${kind}: keine Begruendung`);
  for (const x of o) assert.ok(x.count > 0, `${x.kind}: gemeldet ohne Anlass`);

  // Die Gruppen-Meldung nennt den Ausweg. Eine Auslassung ohne Ausweg ist
  // eine Entschuldigung.
  assert.match(satz('groups'), /Gruppen-Blatt/);
}

// ─── 5. Absicht liest sich nicht wie ein Mangel ────────────────────────────
{
  assert.deepEqual(mvrOmissions([], [], [], 1), [{ kind: 'notes', count: 1 }]);
  assert.match(satz('notes'), /absichtlich|Absicht/, 'die bewusste Auslassung liest sich wie ein Fehler');
  assert.match(satz('notes'), /71/, 'die Entscheidung ist nicht belegt');
}

// ─── 6. Der Weg ist verdrahtet ─────────────────────────────────────────────
{
  const dialog = lies('../src/components/ScheduleDialog.tsx');
  assert.match(dialog, /resolveGroups\(fixtureGroups, fixtures/, 'der Dialog loest die Gruppen nicht auf');
  assert.match(dialog, /mvrOmissions\(fixtures, trusses, fixtureGroups/, 'die Auslassungen werden nicht berechnet');
  assert.match(dialog, /groupTable\(gruppen, t\)/, 'es gibt kein Gruppen-Blatt');
  assert.match(dialog, /exportGroups/, 'das Blatt laesst sich nicht herunterladen');

  // Die alte, von Hand gepflegte Traversen-Meldung ist WEG — sonst stuende
  // dieselbe Auskunft zweimal da, einmal berechnet und einmal behauptet.
  assert.doesNotMatch(dialog, /trusses\.length > 0 && \(/,
    'die handgepflegte Traversen-Meldung steht noch neben der berechneten');

  // Literale i18n-Schluessel: ein `t(`sch.exp.omit.${kind}`)` waere fuer
  // `i18n:check` unsichtbar, und die englische Fassung fehlte still.
  // Der Schluessel-Namensraum unterscheidet sich zwischen dem eigenstaendigen
  // Planer (`sch.*`) und der Suite-Fassung (`dlg.sch.*`). Der Waechter prueft
  // die FORM, nicht den Namensraum -- sonst braeuchte die vendorte Kopie eine
  // eigene Fassung dieser Datei, und die beiden driften ab dem Tag
  // auseinander, an dem jemand nur eine von beiden anfasst.
  const dialogCode = ohneKommentare('../src/components/ScheduleDialog.tsx');
  assert.doesNotMatch(dialogCode, /t\(`(dlg\.)?sch\.exp\.omit\./, 'Template-Schluessel — der i18n-Guard sieht sie nicht');
  // Und jeder Fall holt SEINEN Text. Vertauschte Zweige faende sonst niemand:
  // beide Schluessel stuenden weiter in der Datei.
  for (const [funktion, stamm] of [['omissionNoun', 'omit'], ['omissionNote', 'omitNote']] as const) {
    const rumpf = dialogCode.split(`const ${funktion} = `)[1]?.split('\n};')[0] ?? '';
    const zweige = [...rumpf.matchAll(/case '(\w+)': return t\('(?:dlg\.)?([\w.]+)', '/g)];
    assert.ok(zweige.length >= 12, `${funktion}: nur ${zweige.length} Zweige gefunden`);
    for (const [, kind, key] of zweige) assert.equal(key, `sch.exp.${stamm}.${kind}`, `${funktion}: ${kind} holt einen fremden Text`);
  }

  const app = lies('../src/App.tsx');
  assert.match(app, /fixtureGroups=\{fixtureGroups\}/, 'die Gruppen erreichen den Dialog nicht');

  const pkg = JSON.parse(lies('../package.json')) as { scripts?: Record<string, string> };
  assert.ok(pkg.scripts?.['groups:check'], 'groups:check fehlt in package.json');
}

console.log('OK fixture-groups-check: Gruppen haben Namen, ein Blatt und einen Weg — und was die MVR nicht traegt, steht dabei.');
