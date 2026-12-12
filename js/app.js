import {
  addDays,
  analyze,
  currentTemps,
  dayInfo,
  diffDays,
  symptomsByPhase,
  todayKey,
} from './cycle.js';
import { AccountExists, InvalidLogin, createAccount, deleteAccount, readBackup, unlock } from './vault.js';
import { passwordStrength } from './crypto.js';
import { applyPeriods, parsePeriods } from './importer.js';
import {
  AVOID_NOTE,
  CONCEIVE_TIPS,
  FLAGS,
  FLOW,
  GOALS,
  MOODS,
  MUCUS,
  PHASES,
  REGULARITY,
  SEX,
  SYMPTOMS,
  TESTS,
  labelFor,
} from './content.js';
import { fmtFull, fmtLong, fmtMonth, fmtShort, h, icon, plural, s, sprig, toast } from './ui.js';

const app = document.getElementById('app');
const state = { session: null, view: 'today', month: null, tipCat: null, authMode: 'login', suspendLock: false, grace: 0 };
let A = null; // senaste analysen, räknas om vid varje rendering

const data = () => state.session.data;
const settings = () => data().settings;
const today = () => todayKey();
/** Valda mål. Äldre data har ett enda mål i `goal`. */
const goals = () => settings().goals || [settings().goal || 'track'];
const wants = (id) => goals().includes(id);
function setGoals(list) {
  settings().goals = list;
  delete settings().goal;
  persist();
}

function newData(username) {
  return {
    version: 1,
    username: username.trim(),
    createdAt: todayKey(),
    onboarded: false,
    lastBackup: null,
    settings: {
      goals: ['track'],
      cycleLength: 28,
      periodLength: 5,
      lutealLength: 14,
      history: 6,
      lockAfter: 0,
      customSymptoms: [],
    },
    days: {},
  };
}

/* ---------- Sparande ---------- */

let saveTimer;
let saving = Promise.resolve();

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}

function flush() {
  clearTimeout(saveTimer);
  const session = state.session;
  if (!session) return saving;
  saving = saving.then(() => session.save()).catch(() => toast('Kunde inte spara. Försök igen.'));
  return saving;
}

function setField(key, field, value) {
  const days = data().days;
  const day = { ...(days[key] || {}) };
  const empty = value == null || value === '' || value === 0 || (Array.isArray(value) && value.length === 0);
  if (empty) delete day[field];
  else day[field] = value;
  if (Object.keys(day).length) days[key] = day;
  else delete days[key];
  persist();
}

/* ---------- Låsning ---------- */

async function lock() {
  const session = state.session;
  if (!session) return;
  state.session = null;
  state.grace = 0;
  A = null;
  clearTimeout(saveTimer);
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  state.view = 'today';
  state.authMode = 'login';
  render();
  await saving.then(() => session.save()).catch(() => {});
  session.lock();
}

let hiddenAt = 0;
let lastActive = Date.now();
// Hur länge appen får vara i bakgrunden innan den låses. `grace` ger kort anstånd när man hämtar text från Bilder.
const awayLimit = () => Math.max(settings().lockAfter * 1000, state.grace);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    // Döljer innehållet innan iOS tar sin bild till appväxlaren.
    document.body.classList.add('veiled');
    hiddenAt = Date.now();
    if (state.session) {
      flush();
      if (!state.suspendLock && awayLimit() === 0) lock();
    }
  } else {
    if (state.session && !state.suspendLock && Date.now() - hiddenAt > awayLimit()) lock();
    document.body.classList.remove('veiled');
  }
});
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => (lastActive = Date.now()), { passive: true });
setInterval(() => {
  if (state.session && !state.suspendLock && Date.now() - lastActive > 10 * 60 * 1000) lock();
}, 30000);

/** Delningsbladet och filväljaren kan dölja sidan en stund; lås inte mitt i dem. */
async function withoutAutoLock(fn) {
  state.suspendLock = true;
  try {
    return await fn();
  } finally {
    state.suspendLock = false;
    lastActive = Date.now();
  }
}

/* ---------- Rendering ---------- */

function render() {
  const sameView = app.dataset.view === state.view && state.session;
  const y = window.scrollY;
  app.replaceChildren();
  if (!state.session) {
    app.dataset.view = 'auth';
    app.append(authView());
    return;
  }
  if (!data().onboarded) {
    app.dataset.view = 'onboarding';
    app.append(onboardingView());
    return;
  }
  A = analyze(data(), today());
  app.dataset.view = state.view;
  const views = { today: todayView, calendar: calendarView, insights: insightsView, settings: settingsView };
  app.append(h('main', { class: 'screen' }, views[state.view]()), tabBar());
  window.scrollTo(0, sameView ? y : 0);
}

function go(view) {
  state.view = view;
  app.dataset.view = '';
  window.scrollTo(0, 0);
  render();
}

function tabBar() {
  const tab = (id, label, ic) =>
    h(
      'button',
      { class: 'tab', 'aria-current': state.view === id ? 'page' : null, onclick: () => go(id) },
      icon(ic),
      h('span', { text: label })
    );
  return h(
    'nav',
    { class: 'tabbar', 'aria-label': 'Huvudmeny' },
    tab('today', 'Idag', 'dial'),
    tab('calendar', 'Kalender', 'calendar'),
    h(
      'button',
      { class: 'tab tab-log', onclick: () => openLog(today()) },
      h('span', { class: 'tab-log-disc' }, icon('plus', 24)),
      h('span', { text: 'Logga' })
    ),
    tab('insights', 'Insikter', 'insights'),
    tab('settings', 'Mer', 'more')
  );
}

function topBar(title, quiet = false) {
  return h(
    'header',
    { class: 'top' },
    h('h1', { class: quiet ? 'top-title top-title-quiet' : 'top-title', text: title }),
    h('button', { class: 'icon-btn', 'aria-label': 'Lås appen', onclick: lock }, icon('lock'))
  );
}

/* ---------- Inloggning ---------- */

let failures = 0;
let blockedUntil = 0;

let fieldSeq = 0;
function field(label, input, hint) {
  const id = input.id || (input.id = `f${++fieldSeq}`);
  if (hint) {
    hint.id = `${id}-hint`;
    input.setAttribute('aria-describedby', hint.id);
  }
  return h('div', { class: 'field' }, h('label', { class: 'field-label', for: id, text: label }), input, hint || null);
}

function textInput(props) {
  return h('input', { class: 'input', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', ...props });
}

function strengthMeter(input) {
  const labels = ['För kort', 'Svagt', 'Okej', 'Bra', 'Starkt'];
  const bar = h('span', { class: 'meter-fill' });
  const text = h('span', { class: 'meter-text', text: 'Minst 8 tecken. En mening med fyra ord är både stark och lätt att minnas.' });
  const meter = h('span', { class: 'meter', 'aria-live': 'polite' }, h('span', { class: 'meter-track' }, bar), text);
  input.addEventListener('input', () => {
    const score = passwordStrength(input.value);
    meter.dataset.score = input.value ? score : '';
    text.textContent = input.value ? labels[score] : text.textContent;
  });
  return meter;
}

function busy(button, label) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = label;
  return () => {
    button.disabled = false;
    button.textContent = original;
  };
}

function authView() {
  const mode = state.authMode;
  const error = h('p', { class: 'form-error', role: 'alert' });
  const switchTo = (m) => () => {
    state.authMode = m;
    render();
  };

  const brand = h(
    'header',
    { class: 'auth-brand' },
    sprig(72),
    h('h1', { class: 'wordmark', text: 'Lingon' }),
    h('p', { class: 'auth-tag', text: 'Din cykel. Bara din.' })
  );

  let form;
  if (mode === 'login' || mode === 'register') {
    const isNew = mode === 'register';
    const user = textInput({ name: 'username', autocomplete: 'username', required: true, maxlength: 64 });
    const pw = textInput({
      name: 'password',
      type: 'password',
      autocomplete: isNew ? 'new-password' : 'current-password',
      required: true,
    });
    const pw2 = isNew ? textInput({ type: 'password', autocomplete: 'new-password', required: true }) : null;
    const ack = isNew ? h('input', { type: 'checkbox', class: 'check', required: true }) : null;
    const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: isNew ? 'Skapa konto' : 'Lås upp' });

    form = h(
      'form',
      {
        class: 'auth-form',
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          error.textContent = '';
          if (!user.value.trim() || !pw.value) return (error.textContent = 'Fyll i användarnamn och lösenord.');
          if (Date.now() < blockedUntil) {
            error.textContent = `För många försök. Vänta ${Math.ceil((blockedUntil - Date.now()) / 1000)} sekunder.`;
            return;
          }
          if (isNew) {
            if (pw.value.length < 8) return (error.textContent = 'Lösenordet behöver vara minst 8 tecken.');
            if (pw.value !== pw2.value) return (error.textContent = 'Lösenorden matchar inte.');
            if (!ack.checked) return (error.textContent = 'Bekräfta att du förstår att lösenordet inte kan återställas.');
          }
          const done = busy(submit, isNew ? 'Krypterar…' : 'Låser upp…');
          try {
            state.session = isNew
              ? await createAccount(user.value, pw.value, newData(user.value))
              : await unlock(user.value, pw.value);
            failures = 0;
            navigator.storage?.persist?.();
            render();
          } catch (err) {
            done();
            if (err instanceof AccountExists) error.textContent = 'Det finns redan ett konto med det namnet på den här telefonen.';
            else if (err instanceof InvalidLogin) {
              failures++;
              if (failures >= 5) blockedUntil = Date.now() + 30000 * (failures - 4);
              error.textContent = 'Fel användarnamn eller lösenord.';
              pw.value = '';
              pw.focus();
            } else error.textContent = 'Något gick fel. Försök igen.';
          }
        },
      },
      h(
        'div',
        { class: 'seg seg-auth', role: 'tablist' },
        h('button', { type: 'button', role: 'tab', class: 'seg-btn', 'aria-selected': String(!isNew), onclick: switchTo('login') }, 'Logga in'),
        h('button', { type: 'button', role: 'tab', class: 'seg-btn', 'aria-selected': String(isNew), onclick: switchTo('register') }, 'Nytt konto')
      ),
      field('Användarnamn', user),
      field('Lösenord', pw, isNew ? strengthMeter(pw) : null),
      isNew ? field('Upprepa lösenordet', pw2) : null,
      isNew
        ? h(
            'label',
            { class: 'ack' },
            ack,
            h('span', {
              text: 'Jag förstår att lösenordet inte kan återställas. Glömmer jag det går min data inte att läsa, så jag gör säkerhetskopior.',
            })
          )
        : null,
      error,
      submit
    );
  } else if (mode === 'restore') {
    const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'input input-file', required: true });
    const user = textInput({ autocomplete: 'username', required: true });
    const pw = textInput({ type: 'password', autocomplete: 'current-password', required: true });
    const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Återställ' });
    form = h(
      'form',
      {
        class: 'auth-form',
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          error.textContent = '';
          if (!file.files[0]) return (error.textContent = 'Välj filen med säkerhetskopian.');
          if (!user.value.trim() || !pw.value) return (error.textContent = 'Fyll i användarnamn och lösenord.');
          const done = busy(submit, 'Dekrypterar…');
          try {
            const backup = JSON.parse(await file.files[0].text());
            const restored = await readBackup(backup, pw.value);
            restored.username = user.value.trim();
            state.session = await createAccount(user.value, pw.value, restored);
            navigator.storage?.persist?.();
            render();
            toast('Din data är återställd');
          } catch (err) {
            done();
            error.textContent =
              err instanceof InvalidLogin
                ? 'Fel lösenord för den här säkerhetskopian.'
                : err instanceof AccountExists
                  ? 'Det finns redan ett konto med det namnet. Välj ett annat.'
                  : 'Filen kunde inte läsas som en säkerhetskopia från Lingon.';
          }
        },
      },
      h('h2', { class: 'form-title', text: 'Återställ från säkerhetskopia' }),
      h('p', { class: 'form-lead', text: 'Välj filen och ange lösenordet du hade när den skapades. Ett nytt konto skapas på den här telefonen med samma lösenord.' }),
      field('Säkerhetskopia', file),
      field('Användarnamn på den här telefonen', user),
      field('Lösenord', pw),
      error,
      submit
    );
  } else {
    const user = textInput({ required: true });
    const confirm = textInput({ required: true, placeholder: 'RADERA' });
    form = h(
      'form',
      {
        class: 'auth-form',
        novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault();
          if (!user.value.trim()) return (error.textContent = 'Fyll i användarnamnet.');
          if (confirm.value.trim().toUpperCase() !== 'RADERA') return (error.textContent = 'Skriv RADERA för att bekräfta.');
          await deleteAccount(user.value);
          state.authMode = 'register';
          render();
          toast('Kontot är raderat om det fanns');
        },
      },
      h('h2', { class: 'form-title', text: 'Glömt lösenordet?' }),
      h('p', {
        class: 'form-lead',
        text: 'Lösenordet är själva nyckeln till din krypterade data och sparas ingenstans. Därför kan ingen återställa det. Har du en säkerhetskopia och minns lösenordet till den kan du återställa den. Annars kan du radera kontot och börja om.',
      }),
      field('Användarnamn', user),
      field('Skriv RADERA för att ta bort kontot', confirm),
      error,
      h('button', { class: 'btn btn-danger btn-block', type: 'submit', text: 'Radera kontot' })
    );
  }

  const links = h(
    'div',
    { class: 'auth-links' },
    mode !== 'login' && mode !== 'register'
      ? h('button', { class: 'link', onclick: switchTo('login') }, 'Tillbaka till inloggning')
      : [
          h('button', { class: 'link', onclick: switchTo('restore') }, 'Återställ från säkerhetskopia'),
          h('button', { class: 'link', onclick: switchTo('forgot') }, 'Glömt lösenordet?'),
        ]
  );

  const promise = h(
    'ul',
    { class: 'promise' },
    h('li', {}, icon('shield', 18), h('span', { text: 'Krypteras på telefonen med ditt lösenord.' })),
    h('li', {}, icon('lock', 18), h('span', { text: 'Ingen server, ingen spårning, inget moln. Inget lämnar enheten.' })),
    h('li', {}, icon('key', 18), h('span', { text: 'Bara du har nyckeln.' }))
  );

  return h('div', { class: 'auth' }, brand, form, links, promise);
}

/* ---------- Kom igång ---------- */

function goalPicker(selected, onchange) {
  return h(
    'div',
    { class: 'goals', role: 'group', 'aria-label': 'Mål, välj ett eller flera' },
    Object.entries(GOALS).map(([id, g]) => {
      const on = selected.includes(id);
      return h(
        'button',
        {
          type: 'button',
          role: 'checkbox',
          class: 'goal',
          'aria-checked': String(on),
          onclick: () => {
            const next = Object.keys(GOALS).filter((k) => (k === id ? !on : selected.includes(k)));
            if (!next.length) return toast('Välj minst ett mål.');
            onchange(next);
          },
        },
        h('span', { class: 'goal-label', text: g.label }),
        h('span', { class: 'goal-desc', text: g.desc }),
        h('span', { class: 'goal-check', 'aria-hidden': 'true' }, on ? icon('check', 16) : null)
      );
    })
  );
}

function stepper(label, value, min, max, onchange, unit = 'dagar') {
  let v = value;
  const out = h('output', { class: 'stepper-value', text: v });
  const set = (nv) => {
    v = Math.min(max, Math.max(min, nv));
    out.textContent = v;
    onchange(v);
  };
  return h(
    'div',
    { class: 'stepper' },
    h('span', { class: 'stepper-label', text: label }),
    h(
      'div',
      { class: 'stepper-ctrl' },
      h('button', { type: 'button', class: 'step', 'aria-label': `Färre: ${label}`, onclick: () => set(v - 1) }, '−'),
      h('span', { class: 'stepper-read' }, out, h('span', { class: 'stepper-unit', text: unit })),
      h('button', { type: 'button', class: 'step', 'aria-label': `Fler: ${label}`, onclick: () => set(v + 1) }, '+')
    )
  );
}

function onboardingView() {
  const st = settings();
  const date = h('input', { type: 'date', class: 'input', max: today() });
  const goalList = h('div', {});
  const drawGoals = () =>
    goalList.replaceChildren(
      goalPicker(goals(), (list) => {
        setGoals(list);
        drawGoals();
      })
    );
  drawGoals();
  const imported = h('p', { class: 'field-hint', role: 'status' });

  return h(
    'div',
    { class: 'onboarding' },
    h('p', { class: 'eyebrow', text: `Välkommen, ${data().username}` }),
    h('h1', { class: 'display', text: 'Berätta lite om din cykel' }),
    h('p', { class: 'form-lead', text: 'Du kan ändra allt senare. Inget av det här lämnar telefonen.' }),
    h('h2', { class: 'sub', text: 'Vad vill du använda Lingon till?' }),
    h('p', { class: 'field-hint goals-hint', text: 'Välj ett eller flera.' }),
    goalList,
    h('h2', { class: 'sub', text: 'Senaste mens' }),
    field('Första dagen', date, h('span', { class: 'field-hint', text: 'Minns du inte? Lämna tomt och logga nästa gång den kommer.' })),
    h(
      'button',
      {
        class: 'link link-start',
        onclick: () =>
          openImport((n) => {
            if (n) imported.textContent = `${plural(n, 'mens', 'mens')} importerade. Fältet ovan kan du lämna tomt.`;
          }),
      },
      'Har du antecknat tidigare mens? Importera dem'
    ),
    imported,
    h('h2', { class: 'sub', text: 'Ungefär hur brukar det vara?' }),
    h(
      'div',
      { class: 'card card-flat' },
      stepper('Cykellängd', st.cycleLength, 15, 60, (v) => (st.cycleLength = v)),
      stepper('Mensens längd', st.periodLength, 1, 12, (v) => (st.periodLength = v))
    ),
    h(
      'button',
      {
        class: 'btn btn-primary btn-block',
        onclick: () => {
          // Bara första dagen sparas som loggad; resten av mensen uppskattas från inställningen.
          if (date.value && date.value <= today()) data().days[date.value] = { flow: 3 };
          data().onboarded = true;
          persist();
          render();
        },
      },
      'Kom igång'
    )
  );
}

/* ---------- Idag ---------- */

function tickTone(info, key, cur) {
  if (cur.pregnant) return 'mossa';
  if (info.flow >= 1 || key <= cur.periodEnd) return 'lingon';
  if (wants('avoid') ? info.risk : info.fertile) return 'hjortron';
  return key < cur.ovulation.date ? 'mossa' : 'ljung';
}

function dial() {
  const cur = A.current;
  const t = A.today;
  const N = cur ? Math.max(cur.cycleLength, cur.cycleDay) : 28;
  const C = 160;
  const width = Math.max(3, Math.min(8, 200 / N));
  const svg = s('svg', {
    class: 'dial-svg',
    viewBox: '0 0 320 320',
    role: 'img',
    'aria-label': cur
      ? `Cykeldag ${cur.cycleDay} av ungefär ${cur.cycleLength}. Varje streck är en dag.`
      : 'Ingen cykel loggad än',
  });
  const polar = (i, r) => {
    const a = ((-90 + ((i + 0.5) * 360) / N) * Math.PI) / 180;
    return [C + r * Math.cos(a), C + r * Math.sin(a)];
  };
  for (let i = 0; i < N; i++) {
    const key = cur ? addDays(cur.start, i) : null;
    const info = cur ? dayInfo(A, key) : null;
    const tone = cur ? tickTone(info, key, cur) : 'empty';
    const isToday = key === t;
    const [x1, y1] = polar(i, info?.ovulation ? 104 : 112);
    const [x2, y2] = polar(i, isToday ? 143 : 136);
    const cls = ['tick', `t-${tone}`];
    if (!cur || key > t) cls.push('is-future');
    if (isToday) cls.push('is-today');
    svg.append(s('line', { x1, y1, x2, y2, class: cls.join(' '), 'stroke-width': isToday ? width + 1.5 : width }));
  }
  if (cur) {
    const [x, y] = polar(cur.cycleDay - 1, 153);
    svg.append(s('circle', { cx: x, cy: y, r: 4.5, class: 'today-dot' }));
  }
  const phase = cur ? PHASES[cur.phase] : null;
  return h(
    'section',
    { class: 'dial' },
    svg,
    h(
      'div',
      { class: 'dial-center' },
      cur
        ? [
            h('span', { class: 'dial-label', text: 'Cykeldag' }),
            h('span', { class: 'dial-num', text: cur.cycleDay }),
            h('span', { class: `dial-phase tone-${phase.tone}`, text: phase.name }),
          ]
        : [h('span', { class: 'dial-num dial-num-empty', text: '–' }), h('span', { class: 'dial-label', text: 'Ingen cykel än' })]
    )
  );
}

function statusText() {
  const cur = A.current;
  const t = A.today;
  if (!cur) {
    return {
      title: 'Välkommen till Lingon',
      sub: 'Markera blödning när mensen kommer, så räknar appen ut faser, ägglossning och nästa mens.',
    };
  }
  if (cur.pregnant) {
    const d = diffDays(cur.start, t);
    return { title: `Gravid, vecka ${Math.floor(d / 7)}+${d % 7}`, sub: `Beräknat förlossningsdatum ${fmtFull(cur.dueDate)}.` };
  }
  if (cur.late > 0) {
    return {
      title: `Mensen är ${plural(cur.late, 'dag', 'dagar')} sen`,
      sub: wants('conceive') ? 'Dags att göra ett graviditetstest?' : `Den väntades ${fmtShort(cur.nextPeriod)}.`,
    };
  }
  if (cur.phase === 'mens') {
    return { title: `Mensdag ${cur.cycleDay}`, sub: `Brukar hålla på till omkring ${fmtShort(cur.periodEnd)}.` };
  }
  const info = dayInfo(A, t);
  const ov = cur.ovulation;
  const ovText =
    ov.source === 'bbt'
      ? `Temperaturen visar ägglossning ${fmtShort(ov.date)}.`
      : ov.date >= t
        ? `Ägglossning omkring ${fmtShort(ov.date)}.`
        : `Nästa mens omkring ${fmtShort(cur.nextPeriod)}.`;
  // Med båda målen valda går varningen om risk före.
  if (wants('avoid') && info.risk) {
    return { title: 'Högre risk för graviditet', sub: 'Du är i det beräknade fertila fönstret. Använd skydd.' };
  }
  if (wants('conceive') && info.fertile) {
    const title = info.ovulation
      ? 'Ägglossning idag'
      : info.fertility === 'hog'
        ? 'Hög chans att bli gravid idag'
        : 'Du är i ditt fertila fönster';
    return { title, sub: ovText };
  }
  const n = cur.daysUntilNext;
  const title = n === 0 ? 'Mensen väntas idag' : n === 1 ? 'Mensen väntas imorgon' : `Mens om ${n} dagar`;
  return { title, sub: ovText };
}

function flowButtons(value, onpick) {
  return h(
    'div',
    { class: 'flow', role: 'radiogroup', 'aria-label': 'Blödning' },
    FLOW.map(([v, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          class: `flow-btn flow-${v}`,
          'aria-checked': String(value === v),
          onclick: () => onpick(v),
        },
        h('span', { class: 'flow-drop' }, v === 0 ? h('span', { class: 'flow-none' }) : icon('drop', 12 + v * 3)),
        h('span', { class: 'flow-label', text: label })
      )
    )
  );
}

function logSummary(log) {
  const chips = [];
  for (const id of log.symptoms || []) chips.push(symptomLabel(id));
  for (const id of log.mood || []) chips.push(labelFor(MOODS, id));
  if (log.mucus) chips.push(`Flytningar: ${labelFor(MUCUS, log.mucus).toLowerCase()}`);
  if (log.bbt) chips.push(`${String(log.bbt).replace('.', ',')} °C`);
  if (log.lh) chips.push(`LH ${labelFor(TESTS, log.lh).toLowerCase()}`);
  if (log.pregTest) chips.push(`Graviditetstest ${labelFor(TESTS, log.pregTest).toLowerCase()}`);
  if (log.sex) chips.push(`Sex, ${labelFor(SEX, log.sex).toLowerCase()}`);
  if (log.notes) chips.push('Anteckning');
  return chips;
}

function todayCard(t) {
  const log = data().days[t] || {};
  const chips = logSummary(log);
  return h(
    'section',
    { class: 'card' },
    h('h2', { class: 'card-title', text: 'Blödning idag' }),
    flowButtons(log.flow || 0, (v) => {
      setField(t, 'flow', v);
      render();
    }),
    chips.length ? h('ul', { class: 'tags' }, chips.map((c) => h('li', { class: 'tag', text: c }))) : null,
    h(
      'button',
      { class: 'btn btn-quiet btn-block', onclick: () => openLog(t) },
      chips.length ? 'Ändra dagens logg' : 'Logga symtom, humör och mer'
    )
  );
}

function dailyTip(phaseKey) {
  const all = Object.values(PHASES[phaseKey].tips).flat();
  const n = Math.floor(Date.parse(A.today) / 86400000);
  return all[n % all.length];
}

function phaseCard(key) {
  const p = PHASES[key];
  const cats = Object.keys(p.tips);
  if (!cats.includes(state.tipCat)) state.tipCat = cats[0];
  const list = h('ul', { class: 'tips' });
  const fill = () => list.replaceChildren(...p.tips[state.tipCat].map((tx) => h('li', { text: tx })));
  fill();
  const seg = h(
    'div',
    { class: 'seg', role: 'tablist', 'aria-label': 'Typ av tips' },
    cats.map((c) =>
      h(
        'button',
        {
          role: 'tab',
          class: 'seg-btn',
          'aria-selected': String(c === state.tipCat),
          onclick: (e) => {
            state.tipCat = c;
            seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b === e.currentTarget)));
            fill();
          },
        },
        c
      )
    )
  );
  const own = symptomsByPhase(A)[key === 'sen-luteal' ? 'luteal' : key];
  return h(
    'section',
    { class: `card card-phase tone-${p.tone}` },
    h('p', { class: 'eyebrow eyebrow-tone', text: p.season }),
    h('h2', { class: 'card-title-lg', text: p.name }),
    h('p', { class: 'prose', text: p.body }),
    h('h3', { class: 'sub', text: 'Vanligt att känna' }),
    h('ul', { class: 'feel' }, p.feel.map((f) => h('li', { text: f }))),
    own?.length
      ? h(
          'p',
          { class: 'own' },
          h('span', { class: 'own-label', text: 'Du brukar notera: ' }),
          own.map((o) => `${symptomLabel(o.id).toLowerCase()} (${o.n})`).join(', ')
        )
      : null,
    h('h3', { class: 'sub', text: 'Det här kan hjälpa' }),
    seg,
    list
  );
}

function conceiveCard() {
  const cur = A.current;
  const start = cur.fertileEnd >= A.today ? cur : A.projections[0];
  const fs = start.fertileStart;
  const ovDate = start.ovulation?.date || start.ovulation;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const key = addDays(fs, i);
    const info = dayInfo(A, key);
    days.push(
      h(
        'li',
        { class: `fday fday-${info.fertility}${key === A.today ? ' is-today' : ''}${key === ovDate ? ' is-ov' : ''}` },
        h('span', { class: 'fday-bar' }),
        h('span', { class: 'fday-num', text: Number(key.slice(8)) }),
        h('span', { class: 'fday-wd', text: fmtLong(key).slice(0, 2) })
      )
    );
  }
  const tip = CONCEIVE_TIPS[Math.floor(Date.parse(A.today) / 86400000) % CONCEIVE_TIPS.length];
  return h(
    'section',
    { class: 'card' },
    h('h2', { class: 'card-title', text: 'Ditt fertila fönster' }),
    h('p', { class: 'meta', text: `${fmtShort(fs)} – ${fmtShort(addDays(fs, 6))}. Högst chans de två dagarna före och på ägglossningsdagen.` }),
    h('ol', { class: 'fertile-strip' }, days),
    h('p', { class: 'quote', text: tip }),
    h(
      'details',
      { class: 'more' },
      h('summary', { text: 'Fler råd när du försöker bli gravid' }),
      h('ul', { class: 'tips' }, CONCEIVE_TIPS.map((x) => h('li', { text: x })))
    )
  );
}

function avoidCard() {
  const cur = A.current;
  const w = cur.riskEnd >= A.today ? cur : A.projections[0];
  return h(
    'section',
    { class: 'card card-warn' },
    h('h2', { class: 'card-title', text: 'Dagar med högre risk' }),
    h('p', { class: 'figure-line', text: `${fmtShort(w.riskStart)} – ${fmtShort(w.riskEnd)}` }),
    A.fewCycles
      ? h('p', { class: 'meta', text: 'Du har färre än sex loggade cykler, så fönstret är extra brett och osäkert.' })
      : null,
    h('p', { class: 'prose', text: AVOID_NOTE })
  );
}

function flagsCard() {
  if (!A.flags.length) return null;
  return h(
    'section',
    { class: 'card card-note' },
    h('h2', { class: 'card-title', text: 'Värt att ta upp med vården' }),
    h('ul', { class: 'tips' }, A.flags.map((f) => h('li', { text: FLAGS[f] }))),
    h('p', { class: 'meta', text: 'Det behöver inte betyda att något är fel. En barnmorska, gynekolog eller 1177 kan ge råd.' })
  );
}

function todayView() {
  const t = A.today;
  const cur = A.current;
  const status = statusText();
  const phaseKey = cur ? cur.phase : null;
  return h(
    'div',
    { class: 'view' },
    topBar(fmtLong(t), true),
    dial(),
    h('div', { class: 'status' }, h('h2', { class: 'status-title', text: status.title }), h('p', { class: 'status-sub', text: status.sub })),
    todayCard(t),
    phaseKey
      ? h('section', { class: 'tip-of-day' }, h('p', { class: 'eyebrow', text: 'Dagens tips' }), h('p', { class: 'quote', text: dailyTip(phaseKey) }))
      : null,
    phaseKey ? phaseCard(phaseKey) : null,
    cur && !cur.pregnant && wants('conceive') ? conceiveCard() : null,
    cur && !cur.pregnant && wants('avoid') ? avoidCard() : null,
    flagsCard()
  );
}

/* ---------- Kalender ---------- */

function calendarView() {
  const t = A.today;
  const avoid = wants('avoid');
  state.month ??= t.slice(0, 8) + '01';
  const first = state.month;
  const [y, m] = first.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const shiftMonth = (n) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    state.month = d.toISOString().slice(0, 10);
    render();
  };

  const grid = h('div', { class: 'cal-grid' });
  for (const wd of ['M', 'T', 'O', 'T', 'F', 'L', 'S']) grid.append(h('span', { class: 'cal-wd', 'aria-hidden': 'true', text: wd }));
  for (let i = 0; i < offset; i++) grid.append(h('span', { 'aria-hidden': 'true' }));
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${first.slice(0, 8)}${String(d).padStart(2, '0')}`;
    const info = dayInfo(A, key);
    const cls = ['cal-day'];
    const said = [fmtLong(key)];
    if (info.flow >= 2) cls.push('is-period'), said.push('mens');
    else if (info.flow === 1) cls.push('is-spotting'), said.push('stänkblödning');
    else if (info.predictedPeriod) cls.push('is-predicted'), said.push('väntad mens');
    if (avoid ? info.risk : info.fertile) cls.push('is-fertile'), said.push(avoid ? 'högre risk' : 'fertil');
    if (info.ovulation) cls.push('is-ovulation'), said.push('ägglossning');
    if (key === t) cls.push('is-today'), said.push('idag');
    if (key > t) cls.push('is-future');
    if (info.hasLog) said.push('har anteckningar');
    grid.append(
      h(
        'button',
        {
          class: cls.join(' '),
          'aria-label': said.join(', '),
          onclick: () => (key > t ? toast('Framtida dagar kan inte loggas än.') : openLog(key)),
        },
        h('span', { class: 'cal-num', text: d }),
        info.hasLog ? h('span', { class: 'cal-dot' }) : null
      )
    );
  }

  const legend = h(
    'ul',
    { class: 'legend' },
    h('li', {}, h('span', { class: 'sw sw-period' }), 'Mens'),
    h('li', {}, h('span', { class: 'sw sw-predicted' }), 'Väntad mens'),
    h('li', {}, h('span', { class: 'sw sw-fertile' }), avoid ? 'Högre risk' : 'Fertilt fönster'),
    h('li', {}, h('span', { class: 'sw sw-ovulation' }), 'Ägglossning'),
    h('li', {}, h('span', { class: 'sw sw-dot' }), 'Loggad dag')
  );

  const upcoming = A.current && !A.current.pregnant
    ? h(
        'section',
        { class: 'card' },
        h('h2', { class: 'card-title', text: 'Prognos' }),
        h(
          'dl',
          { class: 'forecast' },
          A.projections.slice(0, 3).flatMap((p) => [
            h('dt', { text: fmtMonth(p.start) }),
            h(
              'dd',
              {},
              h('span', { class: 'fc-item' }, h('span', { class: 'fc-dot fc-period' }), `Mens ${fmtShort(p.start)}`),
              h('span', { class: 'fc-item' }, h('span', { class: 'fc-dot fc-ov' }), `Ägglossning ${fmtShort(p.ovulation)}`)
            ),
          ])
        ),
        h('p', { class: 'meta', text: A.stats.usesDefaults ? 'Bygger på dina inställningar tills du loggat två mens.' : `Bygger på snittet av dina senaste ${plural(A.stats.count, 'cykel', 'cykler')}.` })
      )
    : null;

  return h(
    'div',
    { class: 'view' },
    topBar('Kalender'),
    h(
      'section',
      { class: 'card cal' },
      h(
        'div',
        { class: 'cal-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Föregående månad', onclick: () => shiftMonth(-1) }, icon('left')),
        h('h2', { class: 'cal-title', 'aria-live': 'polite', text: fmtMonth(first) }),
        h('button', { class: 'icon-btn', 'aria-label': 'Nästa månad', onclick: () => shiftMonth(1) }, icon('right'))
      ),
      grid,
      first.slice(0, 7) !== t.slice(0, 7)
        ? h('button', { class: 'link cal-today', onclick: () => ((state.month = null), render()) }, 'Till idag')
        : null
    ),
    legend,
    upcoming
  );
}

/* ---------- Insikter ---------- */

function tickStrip(start, length, periodLength, ovulation, scale, isCurrent) {
  const svg = s('svg', { class: 'strip', viewBox: `0 0 ${scale * 6} 16`, preserveAspectRatio: 'xMinYMid meet', 'aria-hidden': 'true' });
  for (let i = 0; i < length; i++) {
    const key = addDays(start, i);
    let tone = key < ovulation ? 'mossa' : 'ljung';
    if (i < periodLength) tone = 'lingon';
    else if (key === ovulation) tone = 'hjortron';
    const future = isCurrent && key > A.today;
    svg.append(s('rect', { x: i * 6, y: key === ovulation ? 0 : 3, width: 4, height: key === ovulation ? 16 : 10, rx: 2, class: `t-${tone}${future ? ' is-future' : ''}` }));
  }
  return svg;
}

function tempChart() {
  const temps = currentTemps(A);
  if (temps.length < 2) return null;
  const cur = A.current;
  const W = 340;
  const H = 160;
  const L = 36;
  const R = 10;
  const T = 12;
  const B = 24;
  const N = Math.max(cur.cycleLength, temps.at(-1).day, 2);
  const ts = temps.map((x) => x.t);
  const lo = Math.floor((Math.min(...ts) - 0.1) * 10) / 10;
  const hi = Math.ceil((Math.max(...ts) + 0.1) * 10) / 10;
  const x = (d) => L + ((d - 1) / (N - 1)) * (W - L - R);
  const y = (t) => T + ((hi - t) / (hi - lo)) * (H - T - B);
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Basaltemperatur, ${temps.length} mätningar i den här cykeln` });
  const step = hi - lo > 0.8 ? 0.2 : 0.1;
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
    svg.append(s('text', { x: L - 6, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' }, v.toFixed(1).replace('.', ',')));
  }
  for (const d of [1, 7, 14, 21, 28, 35].filter((d) => d <= N)) {
    svg.append(s('text', { x: x(d), y: H - 6, class: 'axis', 'text-anchor': 'middle' }, d));
  }
  if (cur.ovulation.source === 'bbt') {
    const od = diffDays(cur.start, cur.ovulation.date) + 1;
    svg.append(s('line', { x1: L, x2: W - R, y1: y(cur.ovulation.coverline), y2: y(cur.ovulation.coverline), class: 'coverline' }));
    svg.append(s('line', { x1: x(od), x2: x(od), y1: T, y2: H - B, class: 'ovline' }));
  }
  svg.append(s('polyline', { points: temps.map((p) => `${x(p.day)},${y(p.t)}`).join(' '), class: 'temp-line' }));
  for (const p of temps) svg.append(s('circle', { cx: x(p.day), cy: y(p.t), r: 3, class: 'temp-dot' }));
  return h(
    'section',
    { class: 'card' },
    h('h2', { class: 'card-title', text: 'Basaltemperatur' }),
    h('p', {
      class: 'meta',
      text:
        cur.ovulation.source === 'bbt'
          ? `Temperaturskiftet visar att ägglossningen skedde omkring ${fmtShort(cur.ovulation.date)}. Den streckade linjen är stödlinjen.`
          : 'När tre mätningar i rad ligger minst 0,2 °C över de sex föregående markeras ägglossningen.',
    }),
    svg
  );
}

function insightsView() {
  const st = A.stats;
  const recent = A.cycles.filter((c) => c.valid).slice(-8).reverse();
  const cur = A.current;
  const rows = [];
  const scale = Math.max(35, ...recent.map((c) => c.length), cur ? cur.cycleLength : 0, cur ? cur.cycleDay : 0);
  if (cur && !cur.pregnant) {
    const periodLen = diffDays(cur.start, cur.periodEnd) + 1;
    rows.push(
      h(
        'li',
        { class: 'hist-row' },
        h('span', { class: 'hist-date', text: fmtShort(cur.start) }),
        tickStrip(cur.start, Math.max(cur.cycleLength, cur.cycleDay), periodLen, cur.ovulation.date, scale, true),
        h('span', { class: 'hist-len', text: 'nu' })
      )
    );
  }
  for (const c of recent) {
    const ov = c.ovulation ? c.ovulation.date : addDays(c.next, -st.avgLuteal);
    rows.push(
      h(
        'li',
        { class: 'hist-row' },
        h('span', { class: 'hist-date', text: fmtShort(c.start) }),
        tickStrip(c.start, c.length, c.periodLength, ov, scale, false),
        h('span', { class: 'hist-len', text: `${c.length} d` })
      )
    );
  }

  const by = symptomsByPhase(A);
  const phaseOrder = ['mens', 'follikel', 'agglossning', 'luteal'];
  const symptomBlock = phaseOrder.filter((p) => by[p]?.length);

  return h(
    'div',
    { class: 'view' },
    topBar('Insikter'),
    h(
      'section',
      { class: 'hero-stat' },
      h('p', { class: 'eyebrow', text: 'Cykellängd i snitt' }),
      h('p', { class: 'hero-num' }, h('span', { text: st.avgCycle }), h('span', { class: 'hero-unit', text: 'dagar' })),
      h('p', { class: 'hero-sub', text: st.usesDefaults ? 'Från dina inställningar. Logga två mens för att räkna på riktigt.' : `${REGULARITY[st.regularity]} · ${plural(st.count, 'cykel', 'cykler')} i underlaget` }),
      st.usesDefaults ? h('button', { class: 'link link-start', onclick: () => openImport(render) }, 'Har du antecknat tidigare mens? Importera dem') : null
    ),
    h(
      'dl',
      { class: 'stat-row' },
      h('div', {}, h('dt', { text: 'Mens' }), h('dd', { text: `${st.avgPeriod} d` })),
      h('div', {}, h('dt', { text: 'Variation' }), h('dd', { text: st.count >= 2 ? `${st.minCycle}–${st.maxCycle} d` : '–' })),
      h('div', {}, h('dt', { text: 'Lutealfas' }), h('dd', { text: `${st.avgLuteal} d` }), h('span', { class: 'stat-note', text: st.lutealMeasured ? 'uppmätt' : 'antagen' }))
    ),
    rows.length
      ? h(
          'section',
          { class: 'card' },
          h('h2', { class: 'card-title', text: 'Dina cykler' }),
          h('p', { class: 'meta', text: 'Varje streck är en dag. Rött är mens, det höga strecket ägglossning.' }),
          h('ol', { class: 'hist' }, rows)
        )
      : null,
    tempChart(),
    symptomBlock.length
      ? h(
          'section',
          { class: 'card' },
          h('h2', { class: 'card-title', text: 'Mönster per fas' }),
          symptomBlock.map((p) =>
            h(
              'div',
              { class: `pattern tone-${PHASES[p].tone}` },
              h('h3', { class: 'pattern-title', text: PHASES[p].name }),
              h('ul', { class: 'tags' }, by[p].map((o) => h('li', { class: 'tag' }, symptomLabel(o.id), h('span', { class: 'tag-n', text: ` ${o.n}` }))))
            )
          )
        )
      : h('section', { class: 'card card-flat' }, h('p', { class: 'meta', text: 'Logga symtom och humör några cykler, så visar Lingon vad som brukar höra till varje fas.' })),
    flagsCard(),
    h('p', { class: 'disclaimer', text: 'Lingon ger uppskattningar, inga diagnoser. Kontakta vården om något oroar dig.' })
  );
}

/* ---------- Logga en dag ---------- */

function symptomLabel(id) {
  const custom = data().settings.customSymptoms?.find((c) => c.id === id);
  if (custom) return custom.label;
  return SYMPTOMS.some(([k]) => k === id) ? labelFor(SYMPTOMS, id) : labelFor(MOODS, id);
}

function chipGroup(options, selected, multi, onchange, label) {
  return h(
    'div',
    { class: 'chips', role: 'group', 'aria-label': label },
    options.map(([id, text]) => {
      const on = multi ? selected.includes(id) : selected === id;
      return h(
        'button',
        {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(on),
          onclick: () => onchange(multi ? (on ? selected.filter((x) => x !== id) : [...selected, id]) : on ? null : id),
        },
        text
      );
    })
  );
}

function section(title, ...kids) {
  return h('section', { class: 'log-sec' }, h('h3', { class: 'log-title', text: title }), kids);
}

function logContent(key, nav, close) {
  const log = data().days[key] || {};
  const t = A.today;
  const redraw = () => nav(key);
  const set = (f) => (v) => {
    setField(key, f, v);
    redraw();
  };
  const customs = (settings().customSymptoms || []).map((c) => [c.id, c.label]);

  const addCustom = h('input', { class: 'input input-inline', placeholder: 'Eget symtom', maxlength: 30, enterkeyhint: 'done' });
  const addBtn = h('button', {
    type: 'button',
    class: 'btn btn-quiet btn-small',
    onclick: () => {
      const label = addCustom.value.trim();
      if (!label) return;
      const id = 'egen-' + Date.now().toString(36);
      settings().customSymptoms = [...(settings().customSymptoms || []), { id, label }];
      setField(key, 'symptoms', [...(log.symptoms || []), id]);
      redraw();
    },
  }, 'Lägg till');
  addCustom.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), addBtn.click()));

  const bbt = h('input', {
    class: 'input input-temp',
    inputmode: 'decimal',
    placeholder: '36,45',
    value: log.bbt ? String(log.bbt).replace('.', ',') : '',
    'aria-label': 'Basaltemperatur i grader Celsius',
  });
  const bbtMsg = h('span', { class: 'field-hint', text: 'Mät direkt när du vaknar, innan du går upp, helst samma tid varje dag.' });
  bbt.addEventListener('change', () => {
    const raw = bbt.value.trim().replace(',', '.');
    if (!raw) return setField(key, 'bbt', null);
    const v = Number(raw);
    if (!(v >= 34 && v <= 43)) {
      bbtMsg.textContent = 'Ange en temperatur mellan 34 och 43 °C, till exempel 36,45.';
      bbtMsg.classList.add('is-error');
      return;
    }
    bbtMsg.classList.remove('is-error');
    bbtMsg.textContent = 'Sparat.';
    setField(key, 'bbt', Math.round(v * 100) / 100);
  });

  const notes = h('textarea', { class: 'input textarea', rows: 3, maxlength: 2000, placeholder: 'Det här stannar på telefonen, krypterat.', value: log.notes || '' });
  let notesTimer;
  notes.addEventListener('input', () => {
    clearTimeout(notesTimer);
    notesTimer = setTimeout(() => setField(key, 'notes', notes.value.trim()), 300);
  });
  notes.addEventListener('blur', () => setField(key, 'notes', notes.value.trim()));

  return [
    h(
      'header',
      { class: 'sheet-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'Föregående dag', onclick: () => nav(addDays(key, -1)) }, icon('left')),
      h('div', { class: 'sheet-title' }, h('h2', { id: 'log-title', text: key === t ? 'Idag' : fmtLong(key) }), key === t ? h('p', { class: 'meta', text: fmtLong(key) }) : null),
      h('button', { class: 'icon-btn', 'aria-label': 'Nästa dag', disabled: key >= t, onclick: () => nav(addDays(key, 1)) }, icon('right'))
    ),
    h(
      'div',
      { class: 'sheet-body' },
      section('Blödning', flowButtons(log.flow || 0, set('flow'))),
      section(
        'Symtom',
        chipGroup([...SYMPTOMS, ...customs], log.symptoms || [], true, set('symptoms'), 'Symtom'),
        h('div', { class: 'inline-add' }, addCustom, addBtn)
      ),
      section('Humör', chipGroup(MOODS, log.mood || [], true, set('mood'), 'Humör')),
      section(
        'Flytningar',
        chipGroup(MUCUS, log.mucus || null, false, set('mucus'), 'Flytningar'),
        h('p', { class: 'field-hint', text: 'Klara och töjbara flytningar, som äggvita, betyder att du är som mest fertil.' })
      ),
      section('Basaltemperatur', h('div', { class: 'temp-row' }, icon('thermo'), bbt, h('span', { class: 'unit', text: '°C' })), bbtMsg),
      section('Ägglossningstest (LH)', chipGroup(TESTS, log.lh || null, false, set('lh'), 'Ägglossningstest')),
      section('Graviditetstest', chipGroup(TESTS, log.pregTest || null, false, set('pregTest'), 'Graviditetstest')),
      section(
        'Sex',
        chipGroup(SEX, log.sex || null, false, set('sex'), 'Sex'),
        wants('avoid') && log.sex === 'oskyddat' && dayInfo(A, key).risk
          ? h('p', { class: 'field-hint is-error', text: 'Den här dagen ligger i det beräknade riskfönstret. Akut p-piller finns receptfritt på apotek och fungerar bäst ju tidigare det tas.' })
          : null
      ),
      section('Anteckning', notes),
      h('p', { class: 'sealed' }, icon('lock', 16), 'Krypteras och sparas automatiskt')
    ),
    h('footer', { class: 'sheet-foot' }, h('button', { class: 'btn btn-primary btn-block', onclick: close }, 'Klar')),
  ];
}

function openLog(key) {
  if (key > today()) return;
  const dlg = h('dialog', { class: 'sheet', 'aria-labelledby': 'log-title' });
  let current = key;
  const draw = (k) => {
    const sameDay = k === current;
    const scroll = dlg.querySelector('.sheet-body')?.scrollTop || 0;
    current = k;
    A = analyze(data(), today());
    dlg.replaceChildren(...logContent(k, draw, () => dlg.close()));
    if (sameDay) dlg.querySelector('.sheet-body').scrollTop = scroll;
  };
  draw(key);
  dlg.addEventListener('close', () => {
    dlg.remove();
    flush();
    if (state.session) render();
  });
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Importera tidigare mens ---------- */

const IMPORT_GRACE = 5 * 60 * 1000;

function openImport(onDone) {
  const t = today();
  const dlg = h('dialog', { class: 'sheet', 'aria-labelledby': 'import-title' });
  const text = h('textarea', { class: 'input textarea', rows: 5, maxlength: 20000, autocapitalize: 'off', spellcheck: 'false', placeholder: 'Klistra in här' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  let rows = [];
  let skipped = 0;

  const show = (step) => {
    dlg.replaceChildren(...step());
    dlg.querySelector('.sheet-body').scrollTop = 0;
  };
  const head = (title, back) =>
    h(
      'header',
      { class: 'sheet-head' },
      back ? h('button', { class: 'icon-btn', 'aria-label': 'Tillbaka', onclick: back }, icon('left')) : h('span', {}),
      h('div', { class: 'sheet-title' }, h('h2', { id: 'import-title', text: title })),
      h('button', { class: 'icon-btn', 'aria-label': 'Stäng', onclick: () => dlg.close() }, icon('close'))
    );

  const find = () => {
    const res = parsePeriods(text.value, t);
    if (!res.periods.length) {
      error.textContent = text.value.trim()
        ? 'Hittade inga datum. Texten behöver dag och månad, till exempel 12/3 eller 12 mars.'
        : 'Klistra in din text först.';
      return;
    }
    error.textContent = '';
    rows = res.periods.map((p) => ({ start: p.start, length: p.length || settings().periodLength }));
    skipped = res.skipped;
    show(reviewStep);
  };

  const pasteStep = () => [
    head('Importera tidigare mens'),
    h(
      'div',
      { class: 'sheet-body' },
      h('p', { class: 'prose', text: 'Klistra in text där du har antecknat dina mens, så letar Lingon upp datumen. Texten tolkas här på telefonen och skickas ingenstans.' }),
      field('Din text', text, h('span', { class: 'field-hint', text: 'Till exempel 12/3, 12 mars, 2026-03-12 eller 12–16 mars, en mens per rad. Rader om ägglossning hoppas över.' })),
      h(
        'section',
        { class: 'log-sec' },
        h('h3', { class: 'log-title', text: 'Så hämtar du texten' }),
        h(
          'ol',
          { class: 'imp-steps' },
          h('li', {}, h('strong', { text: 'Skärmdump: ' }), 'öppna bilden i Bilder och tryck på Livetext-knappen, eller håll fingret på texten. Välj Markera alla och sedan Kopiera.'),
          h('li', {}, h('strong', { text: 'Anteckningar: ' }), 'markera texten och välj Kopiera.'),
          h('li', {}, 'Kom tillbaka hit, håll fingret i rutan och välj Klistra in.')
        ),
        h('p', { class: 'field-hint', text: 'Appen låses inte om du är tillbaka inom fem minuter.' })
      )
    ),
    h(
      'footer',
      { class: 'sheet-foot imp-foot' },
      error,
      h('button', { class: 'btn btn-primary btn-block', onclick: find }, 'Hitta datum'),
      h('button', {
        class: 'link',
        onclick: () => {
          rows = [{ start: '', length: settings().periodLength }];
          skipped = 0;
          show(reviewStep);
        },
      }, 'Skriv in datumen själv')
    ),
  ];

  const reviewStep = () => {
    const list = h('ol', { class: 'card card-flat imp-list' });
    const summary = h('p', { class: 'prose' });
    const submit = h('button', { class: 'btn btn-primary btn-block', onclick: () => commit() });
    const items = [];

    const valid = () => rows.filter((r) => r.start && r.start <= t);
    const refresh = () => {
      for (const it of items) {
        const r = it.row;
        const earlier = rows.filter((o) => o !== r && o.start && o.start < r.start).map((o) => o.start).sort().at(-1);
        const gap = r.start && earlier ? diffDays(earlier, r.start) : null;
        const odd = gap != null && (gap < 15 || gap > 60);
        it.note.className = `field-hint${r.start > t ? ' is-error' : odd ? ' is-warn' : ''}`;
        it.note.textContent = !r.start
          ? 'Välj första dagen.'
          : r.start > t
            ? 'Datumet ligger i framtiden.'
            : gap != null
              ? `${plural(gap, 'dag', 'dagar')} efter ${fmtShort(earlier)}${odd ? ', kontrollera datumet' : ''}`
              : '';
      }
      const n = valid().length;
      summary.textContent = n
        ? `${plural(n, 'mens', 'mens')} att importera. Kontrollera datum och längd.`
        : 'Lägg till första dagen för varje mens du minns.';
      submit.textContent = n ? `Importera ${plural(n, 'mens', 'mens')}` : 'Importera';
      submit.disabled = !n;
    };

    const addItem = (row) => {
      const date = h('input', { type: 'date', class: 'input', max: t, value: row.start, 'aria-label': 'Första dagen' });
      date.addEventListener('change', () => {
        row.start = date.value;
        refresh();
      });
      const it = { row, note: h('p', {}) };
      it.el = h(
        'li',
        { class: 'imp-row' },
        h(
          'div',
          { class: 'imp-top' },
          date,
          h('button', {
            class: 'icon-btn',
            'aria-label': 'Ta bort raden',
            onclick: () => {
              rows = rows.filter((x) => x !== row);
              items.splice(items.indexOf(it), 1);
              it.el.remove();
              refresh();
            },
          }, icon('close', 18))
        ),
        stepper('Längd', row.length, 1, 14, (v) => (row.length = v)),
        it.note
      );
      items.push(it);
      list.append(it.el);
    };

    const commit = () => {
      const added = applyPeriods(data().days, valid(), settings().periodLength, t);
      persist();
      dlg.close();
      toast(added ? `${plural(added, 'mens', 'mens')} importerade` : 'Inget nytt att lägga till, dagarna fanns redan.');
      onDone?.(added);
    };

    rows.forEach(addItem);
    refresh();
    return [
      head('Granska', () => show(pasteStep)),
      h(
        'div',
        { class: 'sheet-body' },
        summary,
        skipped ? h('p', { class: 'field-hint', text: `${plural(skipped, 'datum', 'datum')} i framtiden hoppades över.` }) : null,
        list,
        h('button', {
          class: 'btn btn-quiet btn-block',
          onclick: () => {
            const row = { start: '', length: settings().periodLength };
            rows.push(row);
            addItem(row);
            refresh();
          },
        }, icon('plus', 18), 'Lägg till mens'),
        h('p', { class: 'field-hint', text: 'Dagar du redan har loggat skrivs inte över. Där texten inte sa hur länge mensen varade används din vanliga längd.' })
      ),
      h('footer', { class: 'sheet-foot' }, submit),
    ];
  };

  show(pasteStep);
  // Ge tid att hämta texten från Bilder eller Anteckningar utan att appen låses.
  state.grace = IMPORT_GRACE;
  dlg.addEventListener('close', () => {
    state.grace = 0;
    dlg.remove();
    flush();
  });
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- Inställningar ---------- */

function modal(title, lead, fields, confirmLabel, onconfirm, danger = false) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const submit = h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'submit', text: confirmLabel });
  const dlg = h('dialog', { class: 'modal' });
  const form = h(
    'form',
    {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        error.textContent = '';
        const done = busy(submit, 'Vänta…');
        try {
          await onconfirm();
          dlg.close();
        } catch (err) {
          done();
          error.textContent = err.message || 'Något gick fel.';
        }
      },
    },
    h('h2', { class: 'form-title', text: title }),
    lead ? h('p', { class: 'form-lead', text: lead }) : null,
    fields,
    error,
    h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => dlg.close() }, 'Avbryt'), submit)
  );
  dlg.append(form);
  dlg.addEventListener('close', () => {
    state.suspendLock = false;
    dlg.remove();
  });
  document.body.append(dlg);
  dlg.showModal();
}

async function verifyPassword(pw) {
  try {
    await unlock(data().username, pw);
  } catch {
    throw new Error('Fel lösenord.');
  }
}

function changePassword() {
  const current = textInput({ type: 'password', autocomplete: 'current-password', required: true });
  const next = textInput({ type: 'password', autocomplete: 'new-password', required: true });
  const again = textInput({ type: 'password', autocomplete: 'new-password', required: true });
  modal(
    'Byt lösenord',
    'All data krypteras om med det nya lösenordet. Gamla säkerhetskopior öppnas fortfarande med det gamla.',
    [field('Nuvarande lösenord', current), field('Nytt lösenord', next, strengthMeter(next)), field('Upprepa nytt lösenord', again)],
    'Byt lösenord',
    async () => {
      if (next.value.length < 8) throw new Error('Det nya lösenordet behöver vara minst 8 tecken.');
      if (next.value !== again.value) throw new Error('Lösenorden matchar inte.');
      await verifyPassword(current.value);
      await flush();
      await state.session.changePassword(next.value);
      toast('Lösenordet är bytt');
    }
  );
}

async function exportBackup() {
  await flush();
  const backup = await state.session.exportBackup();
  const name = `lingon-sakerhetskopia-${today()}.json`;
  const file = new File([JSON.stringify(backup)], name, { type: 'application/json' });
  await withoutAutoLock(async () => {
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err.name === 'AbortError') throw err;
      }
    } else {
      const url = URL.createObjectURL(file);
      const a = h('a', { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  });
  data().lastBackup = today();
  persist();
  render();
  toast('Säkerhetskopian är skapad');
}

function importBackup() {
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'input input-file', required: true });
  file.addEventListener('click', () => (state.suspendLock = true));
  file.addEventListener('change', () => (state.suspendLock = false));
  file.addEventListener('cancel', () => (state.suspendLock = false));
  const pw = textInput({ type: 'password', autocomplete: 'current-password', required: true });
  modal(
    'Importera säkerhetskopia',
    'Datan i filen ersätter allt som finns i det här kontot nu. Ditt nuvarande lösenord behålls.',
    [field('Fil', file), field('Lösenordet säkerhetskopian skapades med', pw)],
    'Ersätt min data',
    async () => {
      if (!file.files[0]) throw new Error('Välj filen med säkerhetskopian.');
      let backup;
      try {
        backup = JSON.parse(await file.files[0].text());
      } catch {
        throw new Error('Filen kunde inte läsas.');
      }
      let restored;
      try {
        restored = await readBackup(backup, pw.value);
      } catch (err) {
        throw new Error(err instanceof InvalidLogin ? 'Fel lösenord för säkerhetskopian.' : 'Det här är inte en säkerhetskopia från Lingon.');
      }
      restored.username = data().username;
      state.session.data = restored;
      await flush();
      render();
      toast('Säkerhetskopian är importerad');
    },
    true
  );
}

function deleteEverything() {
  const pw = textInput({ type: 'password', autocomplete: 'current-password', required: true });
  modal(
    'Radera konto och all data',
    'Allt du loggat raderas från telefonen direkt och kan inte ångras. Säkerhetskopior du sparat någon annanstans påverkas inte.',
    [field('Bekräfta med ditt lösenord', pw)],
    'Radera allt',
    async () => {
      await verifyPassword(pw.value);
      const session = state.session;
      state.session = null;
      clearTimeout(saveTimer);
      await saving;
      await session.destroy();
      state.authMode = 'register';
      render();
      toast('Kontot och all data är raderade');
    },
    true
  );
}

function settingsView() {
  const st = settings();
  const update = (k) => (v) => {
    st[k] = v;
    persist();
  };
  const rerender = (k) => (v) => {
    update(k)(v);
    render();
  };
  const lockOptions = [
    [0, 'Direkt'],
    [60, '1 min'],
    [300, '5 min'],
    [900, '15 min'],
  ];
  const customs = st.customSymptoms || [];
  const backupAge = data().lastBackup ? diffDays(data().lastBackup, today()) : null;

  return h(
    'div',
    { class: 'view' },
    topBar('Mer'),
    h(
      'section',
      { class: 'card account' },
      h('div', { class: 'account-row' }, sprig(40), h('div', {}, h('p', { class: 'account-name', text: data().username }), h('p', { class: 'meta', text: 'Lokalt konto, krypterat på den här telefonen' }))),
      h('button', { class: 'btn btn-quiet btn-block', onclick: lock }, icon('lock', 18), 'Lås nu')
    ),
    h('h2', { class: 'group-title', text: 'Mål' }),
    goalPicker(goals(), (list) => {
      setGoals(list);
      render();
    }),
    h('h2', { class: 'group-title', text: 'Cykel' }),
    h(
      'section',
      { class: 'card card-flat' },
      stepper('Cykellängd', st.cycleLength, 15, 60, update('cycleLength')),
      stepper('Mensens längd', st.periodLength, 1, 12, update('periodLength')),
      stepper('Lutealfas', st.lutealLength, 8, 18, update('lutealLength')),
      stepper('Cykler i snittet', st.history, 3, 12, update('history'), 'st'),
      h('p', { class: 'field-hint', text: 'Längderna används tills du har egna cykler loggade. Lutealfasen ersätts av uppmätt värde när temperatur eller LH-test visar ägglossning.' })
    ),
    h('h2', { class: 'group-title', text: 'Tidigare mens' }),
    h(
      'section',
      { class: 'card card-flat' },
      h('button', { class: 'btn btn-quiet btn-block', onclick: () => openImport((n) => n && go('insights')) }, icon('calendar', 18), 'Importera från anteckningar'),
      h('p', { class: 'field-hint', text: 'Klistra in datum från Anteckningar eller från en skärmdump med Livetext. Du granskar listan innan något sparas.' })
    ),
    customs.length
      ? [
          h('h2', { class: 'group-title', text: 'Egna symtom' }),
          h(
            'section',
            { class: 'card card-flat' },
            h(
              'ul',
              { class: 'list' },
              customs.map((c) =>
                h(
                  'li',
                  { class: 'list-row' },
                  h('span', { text: c.label }),
                  h('button', {
                    class: 'icon-btn',
                    'aria-label': `Ta bort ${c.label}`,
                    onclick: () => {
                      st.customSymptoms = customs.filter((x) => x.id !== c.id);
                      persist();
                      render();
                    },
                  }, icon('close', 18))
                )
              )
            ),
            h('p', { class: 'field-hint', text: 'Lägg till nya symtom direkt när du loggar en dag.' })
          ),
        ]
      : null,
    h('h2', { class: 'group-title', text: 'Säkerhet' }),
    h(
      'section',
      { class: 'card card-flat' },
      h('p', { class: 'row-label', text: 'Lås appen när den lämnas' }),
      h(
        'div',
        { class: 'seg', role: 'radiogroup', 'aria-label': 'Lås appen efter' },
        lockOptions.map(([v, label]) =>
          h('button', { role: 'radio', class: 'seg-btn', 'aria-checked': String(st.lockAfter === v), onclick: () => rerender('lockAfter')(v) }, label)
        )
      ),
      h('p', { class: 'field-hint', text: 'Appen låses också efter tio minuter utan aktivitet.' }),
      h('button', { class: 'btn btn-quiet btn-block', onclick: changePassword }, icon('key', 18), 'Byt lösenord')
    ),
    h('h2', { class: 'group-title', text: 'Säkerhetskopia' }),
    h(
      'section',
      { class: 'card card-flat' },
      h('p', {
        class: `meta${backupAge === null || backupAge > 30 ? ' is-warn' : ''}`,
        text:
          backupAge === null
            ? 'Du har inte gjort någon säkerhetskopia än. Försvinner telefonen eller appen finns datan bara där.'
            : `Senaste säkerhetskopian: ${fmtShort(data().lastBackup)}${backupAge > 30 ? '. Dags för en ny.' : '.'}`,
      }),
      h('button', { class: 'btn btn-quiet btn-block', onclick: () => exportBackup().catch(() => {}) }, icon('share', 18), 'Skapa säkerhetskopia'),
      h('button', { class: 'btn btn-quiet btn-block', onclick: importBackup }, icon('import', 18), 'Importera säkerhetskopia'),
      h('p', { class: 'field-hint', text: 'Filen är krypterad med ditt lösenord och kan sparas i Filer, iCloud Drive eller på en dator utan att någon kan läsa den.' })
    ),
    h('h2', { class: 'group-title', text: 'Integritet' }),
    h(
      'section',
      { class: 'card card-flat' },
      h(
        'ul',
        { class: 'privacy' },
        [
          'All data krypteras med AES-256 och en nyckel som tas fram ur ditt lösenord. Nyckeln finns bara i minnet medan appen är upplåst.',
          'Appen gör inga anrop till internet. Det finns ingen server, inget konto i molnet, ingen analys och inga annonser.',
          'Användarnamnet sparas bara som en hash, så det syns inte i telefonens lagring.',
          'Innehållet döljs när du lämnar appen, så det inte syns i appväxlaren.',
          'Ingen kan återställa ditt lösenord. Därför är säkerhetskopior viktiga.',
        ].map((x) => h('li', {}, icon('check', 16), h('span', { text: x })))
      )
    ),
    h('h2', { class: 'group-title', text: 'Farozon' }),
    h('section', { class: 'card card-flat' }, h('button', { class: 'btn btn-danger btn-block', onclick: deleteEverything }, icon('trash', 18), 'Radera konto och all data')),
    h('p', { class: 'disclaimer', text: 'Lingon 1.0 · Ger uppskattningar, inte medicinska råd och inte ett preventivmedel.' })
  );
}

/* ---------- Start ---------- */

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
render();
