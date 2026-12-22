// ───────────────────────────────────────────────────────────────────────────
// Setzen und zielen mit zwei Klicks (#177).
//
//  1. Gezielt wird nur, solange das Platzieren laeuft und die Leuchte da ist.
//  2. Setzen und Zielen sind EIN Schritt im Verlauf, ein Abbruch ist keiner.
//  3. Die Zeichenflaeche und die App rufen das in der richtigen Reihenfolge auf.
// ───────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aimAt, aimingFixture, cancelAim } from '../src/core/placeAim.ts';
import type { Fixture, PlacedFixture } from '../src/types.ts';

const typ = { id: 't' } as Fixture;
const l = (id: string): PlacedFixture => ({ id, x: 1, y: 1, aimX: 1, aimY: 1 } as PlacedFixture);

assert.equal(aimingFixture(typ, 'a', [l('a')]), 'a');
assert.equal(aimingFixture(null, 'a', [l('a')]), null, 'ohne Platzieren wird weiter gezielt');
assert.equal(aimingFixture(typ, 'a', []), null, 'gezielt wird auf eine geloeschte Leuchte');
assert.equal(aimingFixture(typ, null, [l('a')]), null);

assert.deepEqual(aimAt([l('a'), l('b')], 'b', 4, 5).map((f) => [f.aimX, f.aimY]), [[1, 1], [4, 5]]);

const vorher = {}; const beimSetzen = {}; const danach = {};
const verlauf = [vorher, beimSetzen];
assert.deepEqual(cancelAim([l('a'), l('b')], 'b', verlauf, beimSetzen).map((f) => f.id), ['a']);
assert.deepEqual(verlauf, [vorher], 'der Abbruch laesst einen leeren Schritt zurueck');
const weiter = [vorher, beimSetzen, danach];
cancelAim([l('b')], 'b', weiter, beimSetzen);
assert.equal(weiter.length, 3, 'ein fremder Schritt wurde verworfen');

const plan = readFileSync(new URL('../src/components/PlanCanvas.tsx', import.meta.url), 'utf8');
const ziel = plan.indexOf('if (aimingId) { onAimPlaced(snap(wx), snap(wy), true); return; }');
assert.ok(ziel > 0 && ziel < plan.indexOf('if (fixtureToPlace) { onPlaceFixture('), 'der zweite Klick setzt eine neue Leuchte, statt zu zielen');
assert.match(plan, /if \(aimingId && !dragRef\.current\) onAimPlaced\(snap\(wx\), snap\(wy\), false\);/);
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const aim = app.slice(app.indexOf('const handleAimPlaced'), app.indexOf('const handleDropFixture'));
assert.ok(!/pushHistory/.test(aim), 'das Zielen legt einen zweiten Schritt im Verlauf an');

console.log('OK place-aim-check: zwei Klicks, ein Schritt im Verlauf, Abbruch ohne Rest.');
