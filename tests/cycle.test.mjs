import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  analyze,
  dayInfo,
  detectTempShift,
  diffDays,
  findPeriods,
  phaseOn,
  symptomsByPhase,
} from '../js/cycle.js';

/** Loggar en mens på `len` dagar från `start` (medel, sista dagen lätt). */
function period(days, start, len = 5) {
  for (let i = 0; i < len; i++) days[addDays(start, i)] = { flow: i === len - 1 ? 2 : 3 };
}

test('datumaritmetik går över sommartid och skottår', () => {
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(diffDays('2026-10-24', '2026-10-26'), 2);
});

test('stänkblödning före mens räknas inte som dag 1, en dags lucka bryter inte perioden', () => {
  const days = {
    '2026-01-01': { flow: 1 },
    '2026-01-02': { flow: 3 },
    '2026-01-03': { flow: 3 },
    '2026-01-05': { flow: 2 },
    '2026-01-20': { flow: 1 }, // ensam stänkblödning är ingen mens
  };
  assert.deepEqual(findPeriods(days), [{ start: '2026-01-02', end: '2026-01-05', length: 4 }]);
});

test('snitt, prognos och fas räknas ur de senaste cyklerna', () => {
  const days = {};
  ['2026-08-01', '2026-08-29', '2026-09-27', '2026-10-25', '2026-11-22'].forEach((s) => period(days, s));
  const a = analyze({ days, settings: {} }, '2026-12-01');
  assert.equal(a.stats.count, 4);
  assert.equal(a.stats.avgCycle, 28); // 28, 29, 28, 28
  assert.equal(a.stats.avgPeriod, 5);
  assert.equal(a.current.cycleDay, 10);
  assert.equal(a.current.nextPeriod, '2026-12-20');
  assert.equal(a.current.ovulation.date, '2026-12-06'); // 14 dagar före mens
  assert.equal(a.current.ovulation.source, 'predicted');
  assert.equal(a.current.fertileStart, '2026-12-01');
  assert.equal(a.current.phase, 'agglossning');
  assert.equal(phaseOn(a, '2026-11-24'), 'mens');
  assert.equal(phaseOn(a, '2026-11-28'), 'follikel');
  assert.equal(phaseOn(a, '2026-10-20'), 'sen-luteal');
});

test('utan egna cykler används inställningarna', () => {
  const days = {};
  period(days, '2026-12-01', 1);
  const a = analyze({ days, settings: { cycleLength: 32, periodLength: 6 } }, '2026-12-03');
  assert.equal(a.stats.usesDefaults, true);
  assert.equal(a.current.nextPeriod, '2027-01-02');
  assert.equal(a.current.periodEnd, '2026-12-06');
  assert.equal(a.current.phase, 'mens');
});

test('sen mens räknas och ger fasen "sen"', () => {
  const days = {};
  period(days, '2026-10-01');
  period(days, '2026-10-29');
  const a = analyze({ days, settings: {} }, '2026-11-30');
  assert.equal(a.current.nextPeriod, '2026-11-26');
  assert.equal(a.current.late, 4);
  assert.equal(a.current.phase, 'sen');
  assert.equal(a.projections[0].start, '2026-12-01');
});

test('temperaturskifte enligt 3-över-6 hittar ägglossningen och styr prognosen', () => {
  const days = {};
  period(days, '2026-11-01');
  const low = [36.3, 36.4, 36.35, 36.3, 36.4, 36.38, 36.33, 36.36];
  low.forEach((t, i) => (days[addDays('2026-11-06', i)] = { bbt: t }));
  // dag 14 (2026-11-14) är första höga
  [36.55, 36.6, 36.65, 36.7].forEach((t, i) => (days[addDays('2026-11-14', i)] = { bbt: t }));
  const shift = detectTempShift(days, '2026-11-01', '2026-11-20');
  assert.equal(shift.firstHigh, '2026-11-14');
  assert.equal(shift.ovulation, '2026-11-13');
  assert.equal(shift.coverline, 36.4);

  const a = analyze({ days, settings: {} }, '2026-11-20');
  assert.equal(a.current.ovulation.source, 'bbt');
  assert.equal(a.current.nextPeriod, '2026-11-27'); // ägglossning + 14
  assert.equal(phaseOn(a, '2026-11-20'), 'luteal');
});

test('en för liten temperaturökning räknas inte som skifte', () => {
  const days = {};
  [36.3, 36.4, 36.35, 36.3, 36.4, 36.38, 36.45, 36.5, 36.55].forEach(
    (t, i) => (days[addDays('2026-11-06', i)] = { bbt: t })
  );
  assert.equal(detectTempShift(days, '2026-11-01', '2026-11-30'), null);
});

test('positivt LH-test ger ägglossning dagen efter', () => {
  const days = {};
  period(days, '2026-11-01');
  days['2026-11-15'] = { lh: 'pos' };
  const a = analyze({ days, settings: {} }, '2026-11-17');
  assert.equal(a.current.ovulation.date, '2026-11-16');
  assert.equal(a.current.ovulation.source, 'lh');
});

test('uppmätt lutealfas används i snittet', () => {
  const days = {};
  period(days, '2026-09-01');
  days['2026-09-17'] = { lh: 'pos' }; // ägglossning 18/9
  period(days, '2026-09-29'); // lutealfas 11 dagar
  const a = analyze({ days, settings: {} }, '2026-10-02');
  assert.equal(a.cycles[0].luteal, 11);
  assert.equal(a.stats.avgLuteal, 11);
  assert.equal(a.current.ovulation.date, addDays(a.current.nextPeriod, -11));
});

test('fertilitetsnivå och kalendermetodens riskfönster', () => {
  const days = {};
  const starts = ['2026-05-01', '2026-05-27', '2026-06-25', '2026-07-23', '2026-08-22', '2026-09-19', '2026-10-17'];
  starts.forEach((s) => period(days, s));
  const a = analyze({ days, settings: {} }, '2026-10-20');
  // cykler: 26, 29, 28, 30, 28, 28 → kortaste 26, längsta 30
  assert.equal(a.stats.minCycle, 26);
  assert.equal(a.stats.maxCycle, 30);
  assert.equal(a.current.riskStart, addDays('2026-10-17', 26 - 19)); // cykeldag 8
  assert.equal(a.current.riskEnd, addDays('2026-10-17', 30 - 12)); // cykeldag 19
  const ov = a.current.ovulation.date;
  assert.equal(dayInfo(a, ov).fertility, 'hog');
  assert.equal(dayInfo(a, ov).ovulation, true);
  assert.equal(dayInfo(a, addDays(ov, -4)).fertility, 'medel');
  assert.equal(dayInfo(a, addDays(ov, 3)).fertility, 'lag');
});

test('för långa luckor räknas inte in i snittet och oregelbundenhet flaggas', () => {
  const days = {};
  ['2026-01-01', '2026-01-25', '2026-04-10', '2026-05-12', '2026-06-01', '2026-07-05', '2026-07-27'].forEach((s) =>
    period(days, s)
  );
  const a = analyze({ days, settings: {} }, '2026-07-28');
  assert.equal(a.cycles[1].valid, false); // 75 dagar: troligen en missad loggning
  assert.equal(a.stats.count, 5);
  assert.equal(a.stats.regularity, 'irregular');
  assert.ok(a.flags.includes('irregular'));
});

test('positivt graviditetstest ger graviditetsläge och beräknat datum', () => {
  const days = {};
  period(days, '2026-10-01');
  days['2026-11-02'] = { pregTest: 'pos' };
  const a = analyze({ days, settings: {} }, '2026-11-03');
  assert.equal(a.current.pregnant, true);
  assert.equal(a.current.phase, 'gravid');
  assert.equal(a.current.dueDate, '2027-07-08');
  assert.equal(a.projections.length, 0);
});

test('symtom summeras per fas', () => {
  const days = {};
  period(days, '2026-10-01');
  period(days, '2026-10-29');
  days['2026-10-02'].symptoms = ['kramper'];
  days['2026-10-03'].symptoms = ['kramper', 'trott'];
  days['2026-10-26'] = { symptoms: ['brost'], mood: ['irriterad'] };
  const a = analyze({ days, settings: {} }, '2026-11-01');
  const by = symptomsByPhase(a);
  assert.deepEqual(by.mens[0], { id: 'kramper', n: 2 });
  assert.deepEqual(
    by.luteal.map((x) => x.id),
    ['brost', 'irriterad']
  );
});
