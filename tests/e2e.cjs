// Helhetstest i Chromium med iPhone-mått. Kör: node tests/e2e.cjs http://localhost:8000 <mapp-för-skärmbilder>
// Kräver Playwright (npm i -D playwright && npx playwright install chromium).
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const BASE = process.argv[2] || 'http://localhost:8000';
const OUT = process.argv[3] || path.join(__dirname, '..', 'screenshots');
const USER = 'Anna';
const PW = 'blåbär tåg regn fönster';
const NOTE = 'Hemlig anteckning 4711';

const { defaultBrowserType, ...iphone } = devices['iPhone 13'];

async function seed(page) {
  // Skapar ett konto med några månaders data direkt via appens egen valvmodul.
  await page.evaluate(
    async ({ USER, PW, NOTE }) => {
      const { createAccount } = await import('/js/vault.js');
      const { todayKey, addDays } = await import('/js/cycle.js');
      const t = todayKey();
      const days = {};
      const lengths = [28, 29, 27, 30, 28, 28];
      let start = addDays(t, -11);
      const starts = [start];
      for (const len of lengths) starts.unshift((start = addDays(start, -len)));
      starts.forEach((s, ci) => {
        for (let i = 0; i < 5; i++) days[addDays(s, i)] = { flow: [3, 4, 3, 2, 1][i] };
        days[addDays(s, 0)].symptoms = ['kramper', 'trott'];
        days[addDays(s, 1)].symptoms = ['kramper', 'rygg'];
        days[addDays(s, 1)].mood = ['kanslig'];
        if (ci > 0) {
          days[addDays(s, -2)] = { symptoms: ['brost', 'uppblast'], mood: ['irriterad'] };
          days[addDays(s, -4)] = { symptoms: ['sotsug'], mood: ['irriterad'] };
        }
        days[addDays(s, 9)] = { mood: ['energisk', 'glad'] };
      });
      days[addDays(starts[4], 14)] = { lh: 'pos', mucus: 'aggvita' };
      [36.35, 36.3, 36.42, 36.38, 36.33, 36.4, 36.36, 36.31, 36.37].forEach((v, i) => {
        const k = addDays(t, -8 + i);
        days[k] = { ...(days[k] || {}), bbt: v };
      });
      days[addDays(t, -1)].notes = NOTE;
      days[addDays(t, -1)].mucus = 'kramig';
      const data = {
        version: 1,
        username: USER,
        createdAt: starts[0],
        onboarded: true,
        lastBackup: null,
        settings: { goal: 'conceive', cycleLength: 28, periodLength: 5, lutealLength: 14, history: 6, lockAfter: 300, customSymptoms: [] },
        days,
      };
      await createAccount(USER, PW, data);
    },
    { USER, PW, NOTE }
  );
}

async function login(page, user, pw) {
  await page.getByLabel('Användarnamn').fill(user);
  await page.getByLabel('Lösenord', { exact: true }).fill(pw);
  await page.getByRole('button', { name: 'Lås upp' }).click();
}

/** Låtsas att appen ligger i bakgrunden ett antal minuter och sedan öppnas igen. */
function away(page, minutes) {
  return page.evaluate((m) => {
    const realNow = Date.now;
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = () => realNow() + m * 60 * 1000;
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = realNow;
  }, minutes);
}

async function shot(page, name, opts = {}) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...iphone, locale: 'sv-SE', acceptDownloads: true });
  const page = await context.newPage();
  const outside = [];
  const errors = [];
  page.on('request', (r) => !r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:') && outside.push(r.url()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto(BASE + '/');
  await page.getByRole('heading', { name: 'Lingon' }).waitFor();
  await shot(page, '01-inloggning');

  // Nytt konto via gränssnittet
  await page.getByRole('tab', { name: 'Nytt konto' }).click();
  await page.getByLabel('Användarnamn').fill('Test');
  await page.getByLabel('Lösenord', { exact: true }).fill('kort');
  await page.getByLabel('Upprepa lösenordet').fill('kort');
  await page.locator('.ack input').check();
  await page.getByRole('button', { name: 'Skapa konto' }).click();
  await page.getByText('minst 8 tecken').waitFor();
  await page.getByLabel('Lösenord', { exact: true }).fill(PW);
  await page.getByLabel('Upprepa lösenordet').fill(PW);
  await shot(page, '02-nytt-konto');
  await page.getByRole('button', { name: 'Skapa konto' }).click();
  await page.getByRole('heading', { name: 'Berätta lite om din cykel' }).waitFor();
  await shot(page, '03-kom-igang', { fullPage: true });
  // Flera mål kan väljas, men minst ett måste vara kvar
  const goal = (name) => page.getByRole('checkbox', { name });
  await goal(/Försöker bli gravid/).click();
  await goal(/Vill undvika graviditet/).click();
  await goal(/Följa min cykel/).click();
  for (const [name, on] of [[/Följa min cykel/, 'false'], [/Försöker bli gravid/, 'true'], [/Vill undvika graviditet/, 'true']]) {
    assert.equal(await goal(name).getAttribute('aria-checked'), on);
  }
  await page.getByRole('button', { name: 'Kom igång' }).click();
  await page.getByText('Välkommen till Lingon').waitFor();
  await shot(page, '04-tomt-lage');

  // Logga mens idag via snabbvalet och kontrollera att fasen blir mens
  await page.getByRole('radio', { name: 'Medel' }).first().click();
  await page.getByText('Mensdag 1').waitFor();
  // Båda målens kort visas
  await page.locator('.fertile-strip').waitFor();
  await page.getByRole('heading', { name: 'Dagar med högre risk' }).waitFor();
  await page.getByRole('button', { name: 'Mer', exact: true }).click();
  await goal(/Vill undvika graviditet/).click();
  await goal(/Försöker bli gravid/).click();
  await page.getByText('Välj minst ett mål.').waitFor();
  assert.equal(await goal(/Försöker bli gravid/).getAttribute('aria-checked'), 'true');
  await shot(page, '04b-mal', { clip: { x: 0, y: 0, width: 390, height: 844 } });
  await goal(/Vill undvika graviditet/).click();
  await page.getByRole('button', { name: 'Idag', exact: true }).click();

  // Lås och försök med fel lösenord
  await page.getByRole('button', { name: 'Lås appen' }).click();
  await login(page, 'Test', 'fel lösenord här');
  await page.getByText('Fel användarnamn eller lösenord.').waitFor();
  await login(page, 'Test', PW);
  await page.getByText('Mensdag 1').waitFor();

  // Importera tidigare mens från inklistrad text (som från Anteckningar eller Livetext)
  const dates = await page.evaluate(async () => {
    const { todayKey, addDays } = await import('/js/cycle.js');
    const t = todayKey();
    const M = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
    const d = (k) => Number(k.slice(8));
    const m = (k) => Number(k.slice(5, 7));
    const [a, b, c, e, f] = [-139, -110, -82, -53, -25].map((n) => addDays(t, n));
    const text = [
      'Mina mens',
      `${d(b)}/${m(b)} 5 dagar`,
      c,
      `Ägglossning ${d(c) % 28 + 1}/${m(c)}`,
      `${d(e)} ${M[m(e) - 1]} (6 d)`,
      `${d(f)}/${m(f)}`,
      addDays(t, 20),
    ].join('\n');
    return { text, a, b, c, e, f, bogus: addDays(a, -11) };
  });
  await page.getByRole('button', { name: 'Mer', exact: true }).click();
  await page.getByRole('button', { name: 'Importera från anteckningar' }).click();
  const imp = page.locator('dialog.sheet');
  await imp.getByRole('button', { name: 'Hitta datum' }).click();
  await imp.getByText('Klistra in din text först.').waitFor();
  await imp.getByLabel('Din text').fill(dates.text);
  await shot(page, '13-import-text');
  // Ett par minuter i Bilder för att kopiera texten ska inte låsa appen, trots "Lås direkt"
  await away(page, 2);
  assert.ok(await imp.isVisible(), 'importen ska vara kvar efter en kort stund i en annan app');
  await imp.getByRole('button', { name: 'Hitta datum' }).click();
  await imp.getByText('4 mens att importera').waitFor();
  await imp.getByText('1 datum i framtiden hoppades över.').waitFor();
  const dateInputs = imp.locator('.imp-row input[type=date]');
  assert.deepEqual(await dateInputs.evaluateAll((els) => els.map((x) => x.value)), [dates.b, dates.c, dates.e, dates.f]);
  assert.deepEqual(await imp.locator('.imp-row .stepper-value').allTextContents(), ['5', '5', '6', '5']);
  await imp.getByText(/^29 dagar efter \d+ \p{L}+$/u).waitFor();
  // En äldre mens för hand, och en felskriven rad som varnas för och tas bort
  await imp.getByRole('button', { name: 'Lägg till mens' }).click();
  await dateInputs.last().fill(dates.a);
  await imp.getByRole('button', { name: 'Lägg till mens' }).click();
  await dateInputs.last().fill(dates.bogus);
  await imp.getByText(/^11 dagar efter \d+ \p{L}+, kontrollera datumet$/u).waitFor();
  await shot(page, '14-import-granska');
  await imp.getByRole('button', { name: 'Ta bort raden' }).last().click();
  assert.equal(await imp.getByText('kontrollera datumet').count(), 0);
  await imp.getByRole('button', { name: 'Importera 5 mens' }).click();
  await page.getByText('5 mens importerade').waitFor();
  await page.getByText('5 cykler i underlaget').waitFor();

  // När importen är stängd gäller "Lås direkt" igen
  await away(page, 0);
  await page.getByRole('button', { name: 'Lås upp' }).waitFor();

  // Konto med flera månaders data
  await seed(page);
  await login(page, USER, PW);
  await page.locator('.dial-num').waitFor();
  await shot(page, '05-idag');
  await page.locator('.card-phase').scrollIntoViewIfNeeded();
  await shot(page, '06-idag-fas');
  await page.locator('.fertile-strip').scrollIntoViewIfNeeded();
  await shot(page, '07-idag-fertilt');

  // Logga en dag
  await page.getByRole('button', { name: 'Logga', exact: true }).click();
  const sheet = page.locator('dialog.sheet');
  await sheet.getByRole('button', { name: 'Huvudvärk' }).click();
  await sheet.getByRole('button', { name: 'Glad' }).click();
  await sheet.getByRole('button', { name: 'Som äggvita' }).click();
  await sheet.getByLabel('Basaltemperatur i grader Celsius').fill('36,52');
  await sheet.getByLabel('Basaltemperatur i grader Celsius').blur();
  await sheet.locator('.input-inline').fill('Sug efter salt');
  await sheet.getByRole('button', { name: 'Lägg till' }).click();
  await sheet.getByRole('button', { name: 'Sug efter salt' }).waitFor();
  await shot(page, '08-logga');
  await sheet.getByRole('button', { name: 'Klar' }).click();
  await page.getByText('36,52 °C').waitFor();

  await page.getByRole('button', { name: 'Kalender' }).click();
  await page.locator('.cal-grid').waitFor();
  await shot(page, '09-kalender');

  await page.getByRole('button', { name: 'Insikter' }).click();
  await page.locator('.hero-num').waitFor();
  await shot(page, '10-insikter');
  const avg = await page.locator('.hero-num span').first().textContent();
  assert.equal(avg, '28');
  await page.locator('.pattern').getByText('Känslig').first().waitFor();

  await page.getByRole('button', { name: 'Mer' }).click();
  await shot(page, '11-mer', { fullPage: true });

  // Lagringen får bara innehålla chiffertext
  const raw = await page.evaluate(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('lingon');
        r.onsuccess = () => {
          const q = r.result.transaction('vaults').objectStore('vaults').getAll();
          q.onsuccess = () => res(JSON.stringify(q.result));
        };
      })
  );
  for (const secret of [USER, USER.toLowerCase(), NOTE, 'kramper', 'bbt', 'flow', 'Sug efter salt', '2026-']) {
    assert.ok(!raw.includes(secret), `lagringen innehåller klartext: ${secret}`);
  }
  assert.equal((await page.evaluate(() => Object.keys(localStorage).length)), 0, 'localStorage ska vara tom');

  // Säkerhetskopia: exportera, återställ i en helt ny webbläsarprofil
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Skapa säkerhetskopia' }).click(),
  ]);
  const backupPath = path.join(OUT, 'backup-test.json');
  await download.saveAs(backupPath);
  const backup = require('node:fs').readFileSync(backupPath, 'utf8');
  assert.ok(!backup.includes(NOTE) && !backup.includes('kramper'), 'säkerhetskopian ska vara krypterad');
  require('node:fs').unlinkSync(backupPath);
  const fresh = await browser.newContext({ ...iphone, locale: 'sv-SE' });
  const p2 = await fresh.newPage();
  await p2.goto(BASE + '/');
  await p2.getByRole('button', { name: 'Återställ från säkerhetskopia' }).click();
  await p2.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await p2.getByLabel('Användarnamn på den här telefonen').fill('Anna2');
  await p2.getByLabel('Lösenord').fill('fel');
  await p2.getByRole('button', { name: 'Återställ' }).click();
  await p2.getByText('Fel lösenord för den här säkerhetskopian.').waitFor();
  await p2.getByLabel('Lösenord').fill(PW);
  await p2.getByRole('button', { name: 'Återställ' }).click();
  await p2.locator('.dial-num').waitFor();
  await fresh.close();

  // Appen låses när den lämnas (inställd på 5 min: simulera 6 min i bakgrunden)
  await away(page, 6);
  await page.getByRole('button', { name: 'Lås upp' }).waitFor();

  // Fungerar utan nät när den väl har laddats en gång
  const off = await browser.newContext({ ...iphone, locale: 'sv-SE' });
  const p4 = await off.newPage();
  await p4.goto(BASE + '/');
  await p4.evaluate(() => navigator.serviceWorker.ready);
  await p4.reload();
  await off.setOffline(true);
  await p4.reload();
  await p4.getByRole('heading', { name: 'Lingon' }).waitFor();
  await off.close();

  // Mörkt läge
  const dark = await browser.newContext({ ...iphone, locale: 'sv-SE', colorScheme: 'dark' });
  const p3 = await dark.newPage();
  await p3.goto(BASE + '/');
  await seed(p3);
  await login(p3, USER, PW);
  await p3.locator('.dial-num').waitFor();
  await shot(p3, '12-idag-morkt');
  await dark.close();

  assert.deepEqual(outside, [], 'appen får inte göra anrop utanför sin egen adress');
  assert.deepEqual(errors, [], 'inga fel i konsolen');
  await browser.close();
  console.log('E2E: allt gick igenom');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
