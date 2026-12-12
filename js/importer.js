// Hittar mensdatum i inklistrad text, till exempel från Anteckningar eller från en skärmdump
// via iPhones Livetext. Allt sker på telefonen. Resultatet är ett förslag som användaren granskar.

import { addDays, dayKey, diffDays } from './cycle.js';

const MONTHS = {
  januari: 1, january: 1, jan: 1,
  februari: 2, february: 2, feb: 2,
  mars: 3, march: 3, mar: 3,
  april: 4, apr: 4,
  maj: 5, may: 5,
  juni: 6, june: 6, jun: 6,
  juli: 7, july: 7, jul: 7,
  augusti: 8, august: 8, aug: 8,
  september: 9, sept: 9, sep: 9,
  oktober: 10, october: 10, okt: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};
const MON = `(${Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')})\\.?(?![a-zåäö])`;
const ORD = '(?::?e|:a)?\\.?';
const YEAR = '(?:\\s+(\\d{4}))?';
const DASH = '\\s*[–—-]\\s*';
const NUM_START = '(?<![\\d.,/])';
const NUM_END = '(?![\\d]|[.,]\\d)';

// Ordningen spelar roll: intervall före enskilda datum.
const PATTERNS = [
  // 12–16 mars (2026)
  ['textRange', new RegExp(`${NUM_START}(\\d{1,2})${DASH}(\\d{1,2})${ORD}\\s*${MON}${YEAR}`, 'iu')],
  // 12–16/3(/26)
  ['numRange', new RegExp(`${NUM_START}(\\d{1,2})${DASH}(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{4}|\\d{2}))?${NUM_END}`, 'iu')],
  // 2026-03-12
  ['iso', new RegExp(`${NUM_START}(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${NUM_END}`, 'iu')],
  // 12 mars (2026), 12:e mars
  ['text', new RegExp(`${NUM_START}(\\d{1,2})${ORD}\\s*${MON}${YEAR}`, 'iu')],
  // 12/3, 12.3, 12/3/26, 12/3 2026
  ['num', new RegExp(`${NUM_START}(\\d{1,2})[/.](\\d{1,2})(?:[/.](\\d{4}|\\d{2})|\\s+(20\\d{2}))?${NUM_END}`, 'iu')],
  // 2026 ensamt, som rubrik
  ['year', /(?<![\d.,/-])(20\d{2})(?![\d.,/-])/u],
];

const fullYear = (y) => (y == null ? null : y.length === 2 ? 2000 + Number(y) : Number(y));
const month = (name) => MONTHS[name.toLowerCase().replace('.', '')];

function valid(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  if (y == null) return d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Plockar ut datumtoken i textordning. */
function tokenize(line) {
  const tokens = [];
  let pos = 0;
  while (pos < line.length) {
    let best = null;
    for (const [kind, re] of PATTERNS) {
      const m = re.exec(line.slice(pos));
      if (m && (!best || m.index < best.m.index)) best = { kind, m };
    }
    if (!best) break;
    const { kind, m } = best;
    const at = pos + m.index;
    const end = at + m[0].length;
    let t = null;
    if (kind === 'textRange') {
      const mo = month(m[3]);
      const d1 = Number(m[1]);
      const d2 = Number(m[2]);
      t = { d: d1, m: d2 < d1 ? mo - 1 || 12 : mo, y: fullYear(m[4]), end: { d: d2, m: mo } };
    } else if (kind === 'numRange') {
      const mo = Number(m[3]);
      const d1 = Number(m[1]);
      const d2 = Number(m[2]);
      t = { d: d1, m: d2 < d1 ? mo - 1 || 12 : mo, y: fullYear(m[4]), end: { d: d2, m: mo } };
    } else if (kind === 'iso') t = { d: Number(m[3]), m: Number(m[2]), y: Number(m[1]) };
    else if (kind === 'text') t = { d: Number(m[1]), m: month(m[2]), y: fullYear(m[3]) };
    else if (kind === 'num') t = { d: Number(m[1]), m: Number(m[2]), y: fullYear(m[3] ?? m[4]) };
    else t = { year: Number(m[1]) };
    if (t.year || valid(t.y, t.m, t.d)) tokens.push({ ...t, at, stop: end });
    pos = end;
  }
  return tokens;
}

const key = (y, m, d) => dayKey(Math.round(Date.UTC(y, m - 1, d) / 86400000));

/** Ger varje datum ett år. Utgår från att listan är kronologisk, men vänder den om den verkar gå bakåt. */
function assignYears(tokens, today) {
  const dates = tokens.filter((t) => !t.year);
  const md = (t) => t.m * 31 + t.d;
  let up = 0;
  let down = 0;
  for (let i = 1; i < dates.length; i++) {
    if (dates[i].y != null || dates[i - 1].y != null) continue;
    if (md(dates[i]) > md(dates[i - 1])) up++;
    else if (md(dates[i]) < md(dates[i - 1])) down++;
  }
  const seq = down > up ? [...tokens].reverse() : tokens;

  // Framåt: datum med eget år, eller under en årsrubrik. Hoppar ett år om listan slår runt nyår.
  let context = null;
  let prev = null;
  for (const t of seq) {
    if (t.year) {
      context = t.year;
      prev = null;
      continue;
    }
    if (t.y != null) {
      t.start = key(t.y, t.m, t.d);
      context = t.y;
    } else if (context != null) {
      let k = key(context, t.m, t.d);
      if (prev && diffDays(prev, k) < -60) k = key(++context, t.m, t.d);
      t.start = k;
    }
    if (t.start) prev = t.start;
  }

  // Bakåt: övriga datum hamnar så nära som möjligt före nästa datum (det sista före idag).
  let anchor = today;
  for (let i = seq.length - 1; i >= 0; i--) {
    const t = seq[i];
    if (t.year) continue;
    if (!t.start) {
      const ay = Number(anchor.slice(0, 4));
      let k = valid(ay, t.m, t.d) ? key(ay, t.m, t.d) : null;
      if (!k || k > anchor) k = valid(ay - 1, t.m, t.d) ? key(ay - 1, t.m, t.d) : key(ay - 2, t.m, t.d);
      t.start = k;
    }
    anchor = t.start;
  }

  for (const t of seq) {
    if (t.year || !t.end) continue;
    const y = Number(t.start.slice(0, 4)) + (t.end.m < t.m ? 1 : 0);
    t.stopKey = key(y, t.end.m, t.end.d);
  }
}

/**
 * Tolkar text till förslag på mensperioder: [{ start, length }], där length är null om den inte
 * gick att utläsa. Datum i framtiden räknas i `skipped`.
 */
export function parsePeriods(text, today) {
  const items = [];
  let skipped = 0;
  const tokens = [];
  for (const line of text.split(/\r?\n/)) {
    if (/ägglossning|ovulation|\bÄL\b/i.test(line)) continue;
    const found = tokenize(line);
    // "12/3 – 16/3" eller "12 mars till 16 mars" blir ett intervall.
    for (let i = 0; i + 1 < found.length; i++) {
      const a = found[i];
      const b = found[i + 1];
      if (a.year || b.year || a.end || b.end) continue;
      if (/^\s*([–—-]|till)\s*$/iu.test(line.slice(a.stop, b.at))) {
        a.end = { d: b.d, m: b.m, y: b.y };
        if (a.y == null && b.y != null) a.y = b.m < a.m ? b.y - 1 : b.y;
        a.stop = b.stop;
        found.splice(i + 1, 1);
      }
    }
    found.forEach((t, i) => {
      if (t.year) return;
      const rest = line.slice(t.stop, found[i + 1]?.at ?? line.length);
      const len = rest.match(/^\D{0,12}?(\d{1,2})\s*(?:dagar|dag|dgr|d)(?![a-zåäö])/iu);
      if (len) t.length = Number(len[1]);
    });
    tokens.push(...found);
  }
  assignYears(tokens, today);

  for (const t of tokens) {
    if (t.year) continue;
    if (t.start > today) {
      skipped++;
      continue;
    }
    let length = t.length >= 1 && t.length <= 14 ? t.length : null;
    if (t.stopKey) {
      const span = diffDays(t.start, t.stopKey) + 1;
      if (span >= 1 && span <= 14) length = span;
    }
    items.push({ start: t.start, length, single: !t.stopKey && length == null });
  }

  // Enskilda datum med högst en dags mellanrum är samma mens (t.ex. en lista med varje blödningsdag).
  items.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const periods = [];
  for (const it of items) {
    const last = periods.at(-1);
    const lastEnd = last ? addDays(last.start, (last.length || 1) - 1) : null;
    if (last && it.start <= addDays(lastEnd, 2) && (it.single || last.single)) {
      const end = addDays(it.start, (it.length || 1) - 1);
      if (end > lastEnd) last.length = diffDays(last.start, end) + 1;
      last.single = last.single && it.single;
      continue;
    }
    if (last && it.start === last.start) continue;
    periods.push({ ...it });
  }
  return {
    periods: periods.map(({ start, length, single }) => ({ start, length: single && length === 1 ? null : length })),
    skipped,
  };
}

/** Lägger in perioderna som loggade dagar utan att skriva över det som redan finns. */
export function applyPeriods(days, periods, fallbackLength, today) {
  let added = 0;
  for (const p of periods) {
    if (!p.start || p.start > today) continue;
    const len = Math.min(Math.max(p.length || fallbackLength, 1), 14);
    let touched = false;
    for (let i = 0; i < len; i++) {
      const k = addDays(p.start, i);
      if (k > today) break;
      if (days[k]?.flow) continue;
      days[k] = { ...(days[k] || {}), flow: i === 0 ? 3 : i === len - 1 && len > 2 ? 2 : 3 };
      touched = true;
    }
    if (touched) added++;
  }
  return added;
}

