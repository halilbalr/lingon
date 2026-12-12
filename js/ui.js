// Små DOM-hjälpare. All text sätts som textContent, aldrig som HTML,
// så att anteckningar och namn inte kan injicera kod.

function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

export function s(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
  append(el, kids);
  return el;
}

const PATHS = {
  lock: 'M6 11h12v10H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  dial: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17 M12 3.5v3',
  calendar: 'M4 5.5h16v15H4z M4 10h16 M8.5 3v4 M15.5 3v4',
  plus: 'M12 5v14 M5 12h14',
  insights: 'M5 19v-7 M12 19V5 M19 19v-10',
  more: 'M4 7h16 M4 12h16 M4 17h10',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12 M18 6L6 18',
  drop: 'M12 3.5c3.2 4.2 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.8-6.8 6-11z',
  shield: 'M12 3l7 3v5.5c0 4.3-2.9 8.1-7 9.5c-4.1-1.4-7-5.2-7-9.5V6z M9 12l2 2 4-4',
  share: 'M12 15V4 M7.5 8.5L12 4l4.5 4.5 M5 13v7h14v-7',
  import: 'M12 4v11 M7.5 10.5L12 15l4.5-4.5 M5 13v7h14v-7',
  key: 'M8.5 13a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M11.5 14.5L20 6 M16.5 9.5l2.5 2.5',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
  check: 'M5 12.5l4.5 4.5L19 7',
  thermo: 'M10 13.5V5a2 2 0 0 1 4 0v8.5a4 4 0 1 1-4 0z',
};

export function icon(name, size = 22) {
  return s(
    'svg',
    {
      class: 'icon',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.75,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    },
    s('path', { d: PATHS[name] })
  );
}

/** Lingonkvisten: appens märke, samma teckning som hemskärmsikonen. */
export function sprig(size = 56) {
  const leaf = (cx, cy, rx, ry, rot, cls) =>
    s('ellipse', { cx, cy, rx, ry, transform: `rotate(${rot} ${cx} ${cy})`, class: cls });
  const berry = (cx, cy, r, cls) => s('circle', { cx, cy, r, class: cls });
  return s(
    'svg',
    { class: 'sprig', width: size, height: size, viewBox: '0 0 64 64', 'aria-hidden': 'true' },
    s('path', { d: 'M47 7c-3 9-8 17-15 25', fill: 'none', class: 'sprig-stem', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    s('path', {
      d: 'M32 32c-2 2-4 3-6 4 M32 32c0 3 1 6 3 8 M32 32c3 1 7 2 9 5',
      fill: 'none',
      class: 'sprig-stem',
      'stroke-width': 1.6,
      'stroke-linecap': 'round',
    }),
    leaf(38, 12, 6.5, 3.3, -35, 'sprig-leaf'),
    leaf(51, 17, 6.5, 3.3, 25, 'sprig-leaf sprig-leaf2'),
    leaf(32, 21, 6, 3, -20, 'sprig-leaf sprig-leaf2'),
    leaf(45, 27, 6, 3, 35, 'sprig-leaf'),
    berry(23, 40, 8, 'sprig-berry'),
    berry(42, 42, 7.5, 'sprig-berry sprig-berry2'),
    berry(33, 49, 8.5, 'sprig-berry'),
    berry(20.5, 37.5, 2, 'sprig-shine'),
    berry(40, 39.5, 1.8, 'sprig-shine'),
    berry(30.5, 46, 2.1, 'sprig-shine')
  );
}

const longDate = new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('sv-SE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const asDate = (key) => new Date(key + 'T00:00:00Z');

export const fmtLong = (key) => longDate.format(asDate(key));
export const fmtShort = (key) => shortDate.format(asDate(key)).replace('.', '');
export const fmtMonth = (key) => monthYear.format(asDate(key));
export const fmtFull = (key) => fullDate.format(asDate(key));
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
