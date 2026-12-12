import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPeriods, parsePeriods } from '../js/importer.js';

const TODAY = '2026-12-12';
const starts = (text, today = TODAY) => parsePeriods(text, today).periods;

test('svenska månadsnamn, förkortningar och år', () => {
  assert.deepEqual(starts('Mens 3 sept\nMens 1 okt.\n29:e oktober\n26 nov 2026'), [
    { start: '2026-09-03', length: null },
    { start: '2026-10-01', length: null },
    { start: '2026-10-29', length: null },
    { start: '2026-11-26', length: null },
  ]);
});

test('intervall ger längd: 12–16 mars, 12-16/3 och 12/3 – 16/3', () => {
  assert.deepEqual(starts('12–16 mars\n9-13/4\n7/5 – 11/5\n4 juni till 9 juni'), [
    { start: '2026-03-12', length: 5 },
    { start: '2026-04-09', length: 5 },
    { start: '2026-05-07', length: 5 },
    { start: '2026-06-04', length: 6 },
  ]);
});

test('intervall över månadsskifte', () => {
  assert.deepEqual(starts('29/1–2/2'), [{ start: '2026-01-29', length: 5 }]);
  assert.deepEqual(starts('30 apr - 3 maj'), [{ start: '2026-04-30', length: 4 }]);
});

test('längd i dagar efter datumet', () => {
  assert.deepEqual(starts('mens 14/9 (5 dagar)\n12.10 6 d'), [
    { start: '2026-09-14', length: 5 },
    { start: '2026-10-12', length: 6 },
  ]);
});

test('en lista med varje blödningsdag slås ihop till en mens', () => {
  assert.deepEqual(starts('12/3 13/3 14/3 15/3\n9/4, 10/4, 12/4'), [
    { start: '2026-03-12', length: 4 },
    { start: '2026-04-09', length: 4 },
  ]);
});

test('ISO-datum och tvåsiffriga år', () => {
  assert.deepEqual(starts('2025-11-30\n28/12/25\n2026/01/25'), [
    { start: '2025-11-30', length: null },
    { start: '2025-12-28', length: null },
    { start: '2026-01-25', length: null },
  ]);
});

test('år utan angivelse: listan slutar före idag och slår runt nyår', () => {
  assert.deepEqual(starts('3/11\n1/12\n29/12\n26/1\n23/2', '2026-03-01'), [
    { start: '2025-11-03', length: null },
    { start: '2025-12-01', length: null },
    { start: '2025-12-29', length: null },
    { start: '2026-01-26', length: null },
    { start: '2026-02-23', length: null },
  ]);
});

test('nyaste först vänds rätt', () => {
  assert.deepEqual(
    starts('23 feb\n26 jan\n29 dec\n1 dec', '2026-03-01').map((p) => p.start),
    ['2025-12-01', '2025-12-29', '2026-01-26', '2026-02-23']
  );
});

test('årsrubrik gäller raderna under och byter år vid nyår', () => {
  assert.deepEqual(
    starts('2024\n5 nov\n3 dec\n31 dec\n28 jan').map((p) => p.start),
    ['2024-11-05', '2024-12-03', '2024-12-31', '2025-01-28']
  );
});

test('temperaturer, klockslag, ägglossning och skräp ignoreras', () => {
  const text = 'Temp 36.45 och 36,7\nKl 07.30\nÄgglossning 26/11\nVikt 63.5\nMens 1/12\nTelefon 070-123 45 67';
  assert.deepEqual(starts(text), [{ start: '2026-12-01', length: null }]);
});

test('framtida datum räknas som överhoppade', () => {
  const r = parsePeriods('1 dec\n2027-01-05', TODAY);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.periods, [{ start: '2026-12-01', length: null }]);
});

test('import skriver inte över loggade dagar och hoppar över framtiden', () => {
  const days = { '2026-11-02': { flow: 4, notes: 'redan loggad' } };
  const added = applyPeriods(
    days,
    [
      { start: '2026-11-01', length: 3 },
      { start: '2026-12-10', length: null },
      { start: '2027-01-01', length: 5 },
    ],
    5,
    '2026-12-12'
  );
  assert.equal(added, 2);
  assert.deepEqual(days['2026-11-02'], { flow: 4, notes: 'redan loggad' });
  assert.equal(days['2026-11-01'].flow, 3);
  assert.equal(days['2026-11-03'].flow, 2);
  assert.ok(days['2026-12-12']);
  assert.equal(days['2026-12-13'], undefined);
});
