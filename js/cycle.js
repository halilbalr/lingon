// Ren cykellogik: inga DOM-anrop, ingen lagring. Testas i tests/cycle.test.mjs.
// Datum hanteras som 'ÅÅÅÅ-MM-DD'-strängar och räknas om till dagnummer (UTC),
// så att sommartid aldrig ger en dag för mycket eller för lite.

const DAY_MS = 86400000;

export const DEFAULTS = Object.freeze({
  cycleLength: 28, // dagar, används tills det finns egna cykler
  periodLength: 5,
  lutealLength: 14, // dagar från ägglossning till mens
  history: 6, // antal cykler som räknas in i snitten
});

export function dayNum(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}
export function dayKey(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}
export function todayKey(now = new Date()) {
  return dayKey(Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS));
}
export const addDays = (key, n) => dayKey(dayNum(key) + n);
export const diffDays = (from, to) => dayNum(to) - dayNum(from);
const maxKey = (a, b) => (a > b ? a : b);

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
function sd(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/**
 * Mensperioder ur loggade dagar. Blödningsdagar med högst en dags lucka bildar en grupp.
 * En grupp räknas som mens först när den har minst en dag med lätt blödning eller mer;
 * stänkblödning före första riktiga dagen räknas inte som dag 1.
 */
export function findPeriods(days) {
  const bleeding = Object.keys(days).filter((k) => (days[k].flow || 0) >= 1).sort();
  const groups = [];
  let cur = null;
  for (const k of bleeding) {
    if (cur && diffDays(cur.last, k) <= 2) {
      cur.keys.push(k);
      cur.last = k;
    } else {
      cur = { keys: [k], last: k };
      groups.push(cur);
    }
  }
  const periods = [];
  for (const g of groups) {
    const start = g.keys.find((k) => days[k].flow >= 2);
    if (!start) continue;
    periods.push({ start, end: g.last, length: diffDays(start, g.last) + 1 });
  }
  return periods;
}

/**
 * Temperaturskifte enligt 3-över-6-regeln: tre mätningar i rad över de sex föregående,
 * där den tredje ligger minst 0,2 °C över den högsta av de sex (stödlinjen).
 * Ägglossningen antas ha skett dagen före första höga mätningen.
 */
export function detectTempShift(days, from, to) {
  const temps = [];
  for (let n = dayNum(from); n <= dayNum(to); n++) {
    const k = dayKey(n);
    const t = days[k]?.bbt;
    if (typeof t === 'number' && t > 34 && t < 43) temps.push({ k, t });
  }
  for (let i = 6; i + 2 < temps.length; i++) {
    const coverline = Math.max(...temps.slice(i - 6, i).map((x) => x.t));
    const three = temps.slice(i, i + 3);
    if (three.every((x) => x.t > coverline) && three[2].t >= coverline + 0.2 - 1e-9) {
      return { firstHigh: three[0].k, ovulation: addDays(three[0].k, -1), coverline };
    }
  }
  return null;
}

/** Observerad ägglossning: temperaturskifte går före positivt LH-test (ägglossning ca 1 dag efter). */
export function findOvulation(days, from, to) {
  const shift = detectTempShift(days, from, to);
  if (shift) return { date: shift.ovulation, source: 'bbt', coverline: shift.coverline };
  for (let n = dayNum(from); n <= dayNum(to); n++) {
    if (days[dayKey(n)]?.lh === 'pos') return { date: dayKey(n + 1), source: 'lh' };
  }
  return null;
}

function classify(key, periodEnd, ovulation, next) {
  if (key <= periodEnd) return 'mens';
  if (key < addDays(ovulation, -5)) return 'follikel';
  if (key <= addDays(ovulation, 1)) return 'agglossning';
  if (key < next) return diffDays(key, next) <= 5 ? 'sen-luteal' : 'luteal';
  return 'sen';
}

function fertilityLevel(key, ovulation) {
  const d = diffDays(ovulation, key);
  if (d >= -2 && d <= 0) return 'hog';
  if ((d >= -5 && d <= -3) || d === 1) return 'medel';
  return 'lag';
}

/**
 * Hela analysen som vyerna läser: perioder, avslutade cykler, snitt, nuvarande cykel,
 * prognoser för kommande cykler och hälsosignaler.
 */
export function analyze(data, today) {
  const s = { ...DEFAULTS, ...(data.settings || {}) };
  const days = data.days || {};
  const periods = findPeriods(days).filter((p) => p.start <= today);

  const cycles = [];
  for (let i = 0; i + 1 < periods.length; i++) {
    const start = periods[i].start;
    const next = periods[i + 1].start;
    const length = diffDays(start, next);
    const ovulation = findOvulation(days, start, addDays(next, -1));
    const luteal = ovulation ? diffDays(ovulation.date, next) : null;
    cycles.push({
      start,
      next,
      length,
      periodLength: periods[i].length,
      ovulation,
      luteal: luteal >= 7 && luteal <= 20 ? luteal : null,
      valid: length >= 15 && length <= 60, // annars har troligen en mens inte loggats
    });
  }

  const recent = cycles.filter((c) => c.valid).slice(-s.history);
  const lengths = recent.map((c) => c.length);
  const closedPeriods = periods.filter((p) => p.end < addDays(today, -1) && p.length >= 2);
  const periodLens = closedPeriods.slice(-s.history).map((p) => p.length);
  const luteals = recent.filter((c) => c.luteal).map((c) => c.luteal);

  const stats = {
    count: lengths.length,
    avgCycle: lengths.length ? Math.round(mean(lengths)) : s.cycleLength,
    avgPeriod: periodLens.length ? Math.round(mean(periodLens)) : s.periodLength,
    avgLuteal: luteals.length ? Math.round(mean(luteals)) : s.lutealLength,
    lutealMeasured: luteals.length,
    minCycle: lengths.length ? Math.min(...lengths) : null,
    maxCycle: lengths.length ? Math.max(...lengths) : null,
    sd: Math.round(sd(lengths) * 10) / 10,
    usesDefaults: lengths.length === 0,
  };
  const range = lengths.length ? stats.maxCycle - stats.minCycle : 0;
  stats.regularity =
    lengths.length < 3 ? 'unknown' : range <= 7 ? 'regular' : range <= 9 ? 'variable' : 'irregular';

  // Kalendermetodens försiktiga fönster: cykeldag (kortaste − 18) till (längsta − 11).
  // Cykeldag d är start + (d − 1). Med färre än sex cykler breddas fönstret,
  // eftersom underlaget är för litet.
  const fewCycles = lengths.length < 6;
  const shortest = fewCycles ? Math.min(stats.minCycle ?? stats.avgCycle, stats.avgCycle - 4) : stats.minCycle;
  const longest = fewCycles ? Math.max(stats.maxCycle ?? stats.avgCycle, stats.avgCycle + 4) : stats.maxCycle;
  const riskWindow = (start) => ({
    riskStart: addDays(start, Math.max(shortest - 19, 0)),
    riskEnd: addDays(start, longest - 12),
  });

  let current = null;
  const projections = [];
  const last = periods.at(-1);
  if (last) {
    const start = last.start;
    const cycleDay = diffDays(start, today) + 1;
    const open = last.end >= addDays(today, -1);
    const periodEnd =
      !open && last.length >= 2 ? last.end : maxKey(last.end, addDays(start, stats.avgPeriod - 1));
    const observed = findOvulation(days, start, today);
    const nextPeriod = observed
      ? addDays(observed.date, stats.avgLuteal)
      : addDays(start, stats.avgCycle);
    const ovulation = observed || { date: addDays(nextPeriod, -stats.avgLuteal), source: 'predicted' };
    const late = today > nextPeriod ? diffDays(nextPeriod, today) : 0;
    const pregnant = Object.keys(days).some(
      (k) => k >= start && k <= today && days[k].pregTest === 'pos'
    );
    current = {
      start,
      cycleDay,
      periodEnd,
      ovulation,
      fertileStart: addDays(ovulation.date, -5),
      fertileEnd: addDays(ovulation.date, 1),
      nextPeriod,
      daysUntilNext: diffDays(today, nextPeriod),
      cycleLength: diffDays(start, nextPeriod),
      late,
      pregnant,
      dueDate: addDays(start, 280),
      ...riskWindow(start),
    };
    current.phase = pregnant ? 'gravid' : classify(today, periodEnd, ovulation.date, nextPeriod);

    // Prognoser: när mensen är sen går det inte att veta, så nästa väntas "från imorgon".
    let next = late > 0 ? addDays(today, 1) : nextPeriod;
    for (let j = 0; j < 6 && !pregnant; j++) {
      const ov = addDays(next, stats.avgCycle - stats.avgLuteal);
      projections.push({
        start: next,
        periodEnd: addDays(next, stats.avgPeriod - 1),
        ovulation: ov,
        fertileStart: addDays(ov, -5),
        fertileEnd: addDays(ov, 1),
        ...riskWindow(next),
      });
      next = addDays(next, stats.avgCycle);
    }
  }

  const a = { settings: s, days, periods, cycles, stats, current, projections, today, fewCycles };
  a.flags = healthFlags(a);
  return a;
}

function healthFlags(a) {
  const { stats, current, periods, days, today } = a;
  const flags = [];
  if (stats.count >= 3 && stats.avgCycle < 21) flags.push('short');
  if (stats.count >= 3 && stats.avgCycle > 35) flags.push('long');
  if (stats.count >= 4 && stats.regularity === 'irregular') flags.push('irregular');
  const closed = periods.filter((p) => p.end < addDays(today, -1) && p.length >= 2);
  if (closed.length >= 2 && stats.avgPeriod > 7) flags.push('longPeriod');
  const lastThree = closed.slice(-3);
  const heavy = lastThree.filter((p) => {
    let n = 0;
    for (let d = dayNum(p.start); d <= dayNum(p.end); d++) if (days[dayKey(d)]?.flow === 4) n++;
    return n >= 3;
  });
  if (lastThree.length >= 2 && heavy.length >= 2) flags.push('heavy');
  if (current && !current.pregnant && current.cycleDay > 90) flags.push('absent');
  return flags;
}

/** Fas för valfritt datum (för statistik), eller null om underlaget saknas. */
export function phaseOn(a, key) {
  const { periods, cycles, current, stats } = a;
  let idx = -1;
  for (let i = 0; i < periods.length && periods[i].start <= key; i++) idx = i;
  if (idx < 0) return null;
  if (idx === periods.length - 1) {
    if (key > a.today) return null;
    return current.pregnant ? 'gravid' : classify(key, current.periodEnd, current.ovulation.date, current.nextPeriod);
  }
  const c = cycles[idx];
  if (!c.valid) return null;
  const p = periods[idx];
  const periodEnd = p.length >= 2 ? p.end : addDays(p.start, stats.avgPeriod - 1);
  const ov = c.ovulation ? c.ovulation.date : addDays(c.next, -stats.avgLuteal);
  return classify(key, periodEnd, ov, c.next);
}

/** Det kalendern behöver veta om en dag. */
export function dayInfo(a, key) {
  const log = a.days[key];
  const info = {
    flow: log?.flow || 0,
    hasLog: !!log && Object.keys(log).some((f) => f !== 'flow'),
    predictedPeriod: false,
    fertile: false,
    ovulation: false,
    ovulationSource: null,
    fertility: null,
    risk: false,
  };
  const windows = [];
  const cur = a.current;
  if (cur) {
    windows.push({ ...cur, ovulation: cur.ovulation.date, source: cur.ovulation.source, start: cur.start });
    if (!cur.pregnant && key > a.today && key <= cur.periodEnd && !info.flow) info.predictedPeriod = true;
  }
  for (const p of a.projections) {
    windows.push({ ...p, source: 'predicted' });
    if (key >= p.start && key <= p.periodEnd && key > a.today && !info.flow) info.predictedPeriod = true;
  }
  for (const w of windows) {
    if (cur?.pregnant) break;
    if (key >= w.fertileStart && key <= w.fertileEnd) {
      info.fertile = true;
      info.fertility = fertilityLevel(key, w.ovulation);
    }
    if (key === w.ovulation) {
      info.ovulation = true;
      info.ovulationSource = w.source;
    }
    if (key >= w.riskStart && key <= w.riskEnd) info.risk = true;
  }
  for (const c of a.cycles) {
    if (c.ovulation && c.ovulation.date === key) {
      info.ovulation = true;
      info.ovulationSource = c.ovulation.source;
    }
  }
  if (!info.fertility && cur && !cur.pregnant && key >= cur.start) info.fertility = 'lag';
  return info;
}

/** Vanligaste symtom och humör per fas, för insiktsvyn. */
export function symptomsByPhase(a) {
  const counts = {};
  for (const [key, log] of Object.entries(a.days)) {
    let phase = phaseOn(a, key);
    if (!phase || phase === 'sen' || phase === 'gravid') continue;
    if (phase === 'sen-luteal') phase = 'luteal';
    for (const id of [...(log.symptoms || []), ...(log.mood || [])]) {
      counts[phase] ??= {};
      counts[phase][id] = (counts[phase][id] || 0) + 1;
    }
  }
  const out = {};
  for (const [phase, c] of Object.entries(counts)) {
    out[phase] = Object.entries(c)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 5)
      .map(([id, n]) => ({ id, n }));
  }
  return out;
}

/** Temperaturer i nuvarande cykel, för kurvan. */
export function currentTemps(a) {
  if (!a.current) return [];
  const out = [];
  for (let n = dayNum(a.current.start); n <= dayNum(a.today); n++) {
    const k = dayKey(n);
    const t = a.days[k]?.bbt;
    if (typeof t === 'number') out.push({ k, day: n - dayNum(a.current.start) + 1, t });
  }
  return out;
}
