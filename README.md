# Lingon

Privat mensdagbok för iPhone. Följ din cykel, se vilken fas du är i, när ägglossningen väntas och
vad som kan hjälpa dig att må bättre. All data krypteras med ditt lösenord och stannar på telefonen.

Lingon är en webbapp (PWA) som installeras från Safari till hemskärmen. Den behöver inte App Store,
fungerar helt utan nät och gör inga anrop till någon server.

<p>
  <img src="docs/idag.png" width="240" alt="Idag-vyn med cykelurtavlan">
  <img src="docs/kalender.png" width="240" alt="Kalendern">
  <img src="docs/insikter.png" width="240" alt="Insikter">
</p>

## Funktioner

- **Idag**: en urtavla där varje streck är en dag i cykeln, med dagens cykeldag, fas och vad som väntar.
  Logga blödning med ett tryck.
- **Faser**: menstruation, follikelfas, ägglossning, lutealfas och sen lutealfas (PMS). För varje fas
  finns vad som händer i kroppen, vad som är vanligt att känna och tips om mat, rörelse, vila och att
  må bra. Dagens tips byts varje dag.
- **Dina mönster**: appen visar vilka symtom och vilket humör du brukar notera i varje fas.
- **Logga en dag**: blödning, symtom (även egna), humör, flytningar, basaltemperatur, ägglossningstest
  (LH), graviditetstest, sex och anteckningar. Allt sparas krypterat direkt.
- **Prognoser**: nästa mens, ägglossning och fertilt fönster utifrån snittet av dina senaste cykler.
  Ägglossningen bekräftas av temperaturskifte (3-över-6-regeln) eller positivt LH-test, och uppmätt
  lutealfas ersätter standardvärdet på 14 dagar.
- **Tre mål**, välj ett eller flera:
  - *Följa min cykel*
  - *Försöker bli gravid*: fertilt fönster dag för dag och råd, till exempel om folsyra
  - *Vill undvika graviditet*: dagar med högre risk enligt kalendermetoden och en tydlig påminnelse om
    att appen inte är ett preventivmedel

  Med både *Försöker bli gravid* och *Vill undvika graviditet* valda visas båda korten, och kalendern
  och statusraden markerar riskdagarna, eftersom det fönstret är det bredare och försiktigare.
- **Sen mens och graviditet**: appen räknar dagarna och föreslår graviditetstest. Ett positivt test
  ger graviditetsläge med vecka och beräknat förlossningsdatum.
- **Insikter**: snittlängd, variation, regelbundenhet, varje cykel som en rad streck och en
  temperaturkurva.
- **Importera tidigare mens**: klistra in text där du har antecknat dina mens, till exempel från
  Anteckningar eller från en skärmdump. Lingon hittar datumen, du granskar listan och rättar det som
  blivit fel, och först då sparas något. Se [Importera från anteckningar](#importera-från-anteckningar).
- **Hälsosignaler**: en lugn notis om cyklerna är kortare än 21 eller längre än 35 dagar, varierar mer
  än nio dagar, om mensen varar längre än sju dagar, om blödningarna är rikliga eller om mensen
  uteblivit i 90 dagar.
- Mörkt läge, etiketter för skärmläsare och tryckytor på minst 44 punkter.

## Integritet och säkerhet

Mensinator, som det här projektet tittade på, skyddar datan genom att inte ha någon nätbehörighet,
inget konto och ingen molnbackup, och genom att kunna dölja skärmen. Lingon gör motsvarande på webben
och krypterar dessutom all data:

| Mensinator (Android) | Lingon (iPhone, PWA) |
|---|---|
| Ingen INTERNET-behörighet | Content-Security-Policy med `connect-src 'none'`: sidan kan inte skicka något någonstans |
| Lokal SQLite-databas | Lokal IndexedDB, krypterad med AES-256-GCM |
| Ingen inloggning | Lokalt konto: nyckeln tas fram ur ditt lösenord med PBKDF2-SHA256, 600 000 iterationer |
| `allowBackup="false"` | Det som hamnar i en iPhone-backup är bara chiffertext |
| `FLAG_SECURE` | Innehållet döljs och appen låses när den lämnas |
| Export och import | Krypterad säkerhetskopia som bara öppnas med lösenordet |

Så här fungerar det:

- Lösenordet sparas ingenstans. Nyckeln skapas när du loggar in, kan inte exporteras och glöms när
  appen låses.
- Varje sparning krypteras med ett nytt slumpat IV. Fel lösenord eller ändrad data upptäcks och avvisas.
- Användarnamnet sparas bara som en SHA-256-hash. Den som kommer åt telefonens lagring ser inte vem
  kontot tillhör eller vad som loggats.
- Flera personer kan ha var sitt konto på samma telefon.
- Appen låses direkt när den lämnas (eller efter 1, 5 eller 15 minuter, som du väljer) och efter tio
  minuter utan aktivitet. Fem felaktiga lösenord i rad ger en spärrtid.
- Inga typsnitt, bibliotek eller skript laddas utifrån. Allt är vanlig JavaScript, och kryptot är
  webbläsarens inbyggda Web Crypto.
- All text som visas sätts som text, aldrig som HTML, så anteckningar kan inte köra kod.

**Det finns ingen återställning.** Glömmer du lösenordet går datan inte att läsa, inte ens för den som
byggt appen. Gör en säkerhetskopia då och då (Mer → Skapa säkerhetskopia) och spara filen i Filer
eller iCloud Drive. Den är krypterad.

### Vad den som driftar webbplatsen ser

Webbservern som levererar appens filer ser bara att filerna hämtas: IP-adress och tidpunkt vid
installation och uppdatering. Den ser aldrig något du loggar. Eftersom servern levererar koden kan den
som kontrollerar den i teorin byta ut koden. Det säkraste är därför att du själv kontrollerar var
appen ligger, till exempel ditt eget GitHub-repo med GitHub Pages.

## Installera på iPhone

Appen måste ligga på en HTTPS-adress en gång för att kunna installeras, till exempel GitHub Pages,
Cloudflare Pages eller Netlify. Det är bara statiska filer, ingen server behövs.

1. Öppna adressen i **Safari** på iPhone.
2. Tryck på **Dela** och välj **Lägg till på hemskärmen**.
3. Öppna Lingon från hemskärmen och skapa ditt konto.

Bra att veta:

- Använd alltid ikonen på hemskärmen. Appen på hemskärmen har sin egen lagring, skild från Safari.
- Raderar du ikonen från hemskärmen raderas också datan. Gör en säkerhetskopia först.
- Låt iCloud-nyckelringen spara lösenordet om du vill. Då kan du logga in med Face ID.
- Ikonen och namnet "Lingon" avslöjar inte vad appen är till för.

## Importera från anteckningar

Har du skrivit upp dina mens någon annanstans kan du föra över dem: **Mer → Importera från
anteckningar**, eller länken under datumfältet när du skapar kontot.

1. Kopiera texten.
   - **Skärmdump**: öppna bilden i Bilder och tryck på Livetext-knappen, eller håll fingret på texten.
     Välj Markera alla och sedan Kopiera. iPhone läser texten i bilden själv, utan nät.
   - **Anteckningar**: markera texten och välj Kopiera.
2. Gå tillbaka till Lingon, klistra in och tryck **Hitta datum**. Appen låses inte om du är tillbaka
   inom fem minuter, även med "Lås direkt".
3. Granska listan. Varje rad visar hur många dagar det var sedan mensen före, och en cykel kortare än
   15 eller längre än 60 dagar markeras så att du kan kontrollera datumet. Ändra datum och längd, ta
   bort rader eller lägg till fler.
4. Tryck **Importera**.

Lingon förstår till exempel `12/3`, `12.3.2025`, `12 mars`, `12:e mars 2025`, `2025-03-12`, `12–16 mars`
och `12/3 – 16/3`, en mens per rad. En längd som `5 dagar` eller `(6 d)` efter datumet används, annars
din vanliga menslängd. En lista med varje blödningsdag slås ihop till en mens. Saknas året räknar appen
bakåt från idag, och en rad med bara ett årtal, som `2024`, gäller raderna under den. Rader om ägglossning
och datum i framtiden hoppas över, och dagar du redan har loggat skrivs aldrig över.

Bilden laddas aldrig upp i Lingon. Det är bara texten som klistras in, och den tolkas på telefonen.

## Begränsningar

- **Inga pushnotiser.** Påminnelser på iPhone kräver en server som skickar dem, och det strider mot
  idén att inget ska lämna telefonen.
- **Ingen synk mellan enheter.** Flytta datan med en säkerhetskopia.
- Prognoserna är uppskattningar. De blir bättre efter några cykler och med temperatur eller LH-test.
- Lingon ger allmän information, inte medicinsk rådgivning, och är **inte ett preventivmedel**.

## Utveckla och testa

Kör lokalt (service workern fungerar på `localhost`):

```bash
python3 -m http.server 8000
# öppna http://localhost:8000
```

Tester:

```bash
node --test tests/*.test.mjs                 # cykellogik, kryptering och import
node tests/e2e.cjs http://localhost:8000 /tmp/skarmbilder   # helhetstest i Chromium, kräver Playwright
```

Helhetstestet skapar konton, loggar, låser och låser upp, kontrollerar att lagringen och
säkerhetskopian bara innehåller chiffertext, att inga anrop går utanför appens egen adress, att
säkerhetskopian kan återställas i en ny webbläsare, att import från inklistrad text fungerar, att
appen låses efter bortavaro och att den startar utan nät.

**När du ändrar en fil:** höj `VERSION` i `sw.js`, annars får telefonen inte uppdateringen.

### Filer

| Fil | Innehåll |
|---|---|
| `js/cycle.js` | Cykellogik: perioder, snitt, prognoser, faser, temperaturskifte. Ren JavaScript utan DOM. |
| `js/crypto.js` | Nyckelhärledning, kryptering, lösenordsstyrka |
| `js/vault.js` | Krypterade konton i IndexedDB, säkerhetskopior |
| `js/importer.js` | Hittar mensdatum i inklistrad text |
| `js/content.js` | Alla texter om faser, symtom och mål |
| `js/app.js` | Vyerna |
| `js/ui.js` | DOM-hjälpare, ikoner, datumformat |
| `css/app.css` | Utseende, ljust och mörkt läge |
| `sw.js` | Offlinestöd |
