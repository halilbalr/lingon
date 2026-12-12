// Texter om faser, symtom och mål. Allmän information, inte medicinsk rådgivning.

export const PHASES = {
  mens: {
    name: 'Menstruation',
    season: 'Inre vinter',
    tone: 'lingon',
    body:
      'Östrogen och progesteron är som lägst. Livmoderns slemhinna stöts ut, och kroppen börjar samtidigt förbereda nästa cykel.',
    feel: ['Mensvärk och kramper', 'Trötthet och lägre energi', 'Ryggvärk eller huvudvärk', 'Lättnad när PMS släpper'],
    tips: {
      Mat: [
        'Järnrik mat som bönor, linser, mörka bladgrönsaker, fisk eller kött ersätter järn du förlorar.',
        'Ät järnkällor tillsammans med C-vitamin, till exempel paprika eller citrus, så tas järnet upp bättre.',
        'Varm dryck och soppa kan kännas lugnande för magen.',
      ],
      Rörelse: [
        'En lugn promenad eller mjuk yoga kan lindra kramper genom bättre blodcirkulation.',
        'Lyssna på kroppen: vila är också träning den här veckan.',
      ],
      Vila: [
        'Värmekudde på magen eller ländryggen slappnar av musklerna i livmodern.',
        'Planera in lugnare kvällar om du kan, och lägg dig lite tidigare.',
      ],
      'Må bra': [
        'Receptfria smärtstillande som ibuprofen eller naproxen fungerar bäst om de tas tidigt. Läs bipacksedeln.',
        'Säg nej till sådant som kan vänta. Det är inte lathet, det är återhämtning.',
      ],
    },
  },
  follikel: {
    name: 'Follikelfas',
    season: 'Inre vår',
    tone: 'mossa',
    body:
      'FSH får äggblåsor i äggstockarna att mogna och östrogenet stiger. Slemhinnan i livmodern byggs upp igen.',
    feel: ['Mer energi och ork', 'Bättre humör och motivation', 'Lust att träffa folk', 'Ofta klarare hy'],
    tips: {
      Mat: [
        'Protein och fullkorn ger jämn energi till mer aktiva dagar.',
        'Fermenterad mat och fibrer, som surkål, yoghurt och havre, är bra för magen.',
      ],
      Rörelse: [
        'Bra läge för intensivare pass och styrketräning. Många orkar mer nu.',
        'Testa något nytt: en ny klass, en längre löprunda, ett nytt pass.',
      ],
      Vila: ['Energin är hög, men håll fast vid regelbundna sovtider så räcker den längre.'],
      'Må bra': [
        'Starta projekt och planera. Fokus och kreativitet brukar vara höga nu.',
        'Boka in det sociala du skjutit upp.',
      ],
    },
  },
  agglossning: {
    name: 'Ägglossning',
    season: 'Inre sommar',
    tone: 'hjortron',
    body:
      'Östrogentoppen utlöser en LH-topp och ägget frigörs ungefär ett dygn senare. Ägget lever 12–24 timmar, spermier upp till fem dagar, därför är fönstret sex dagar långt.',
    feel: [
      'Klara, töjbara flytningar som äggvita',
      'Ökad sexlust',
      'Ägglossningsvärk på ena sidan',
      'Temperaturen stiger 0,2–0,5 °C efteråt',
    ],
    tips: {
      Mat: [
        'Drick ordentligt. Vätska hjälper också flytningarna att bli rikligare.',
        'Grönsaker, bär och fullkorn håller blodsockret jämnt när energin är hög.',
      ],
      Rörelse: ['Många når sin högsta kraft och uthållighet nu. Passa på med det som kräver mycket ork.'],
      Vila: ['Mät basaltemperaturen direkt när du vaknar, innan du går upp, för att se skiftet efter ägglossningen.'],
      'Må bra': [
        'Bra tid för viktiga samtal och presentationer. Många känner sig mer verbala och självsäkra.',
        'Lägg märke till flytningarna. De är kroppens egen fertilitetssignal.',
      ],
    },
  },
  luteal: {
    name: 'Lutealfas',
    season: 'Inre höst',
    tone: 'ljung',
    body:
      'Gulkroppen bildar progesteron, som höjer temperaturen och gör slemhinnan redo för ett befruktat ägg. Blir det ingen graviditet sjunker hormonerna mot slutet och mensen kommer.',
    feel: ['Lugn och mer inåtvänd', 'Större aptit', 'Lätt svullnad', 'Behov av struktur och rutiner'],
    tips: {
      Mat: [
        'Ät regelbundet och välj långsamma kolhydrater som havre, rotfrukter och fullkorn för jämnare blodsocker.',
        'Magnesiumrik mat som nötter, frön, baljväxter och mörk choklad kan dämpa spänningar.',
      ],
      Rörelse: ['Måttlig träning, som promenader, simning, pilates och yoga, passar bra när energin sjunker.'],
      Vila: ['Progesteron kan göra dig sömnigare. Ge dig själv lite mer sömn.'],
      'Må bra': [
        'Bra tid att avsluta, städa upp och organisera i stället för att starta nytt.',
        'Skriv ner hur du mår. Mönster blir tydliga efter några cykler.',
      ],
    },
  },
  'sen-luteal': {
    name: 'Sen lutealfas',
    season: 'Inre senhöst',
    tone: 'ljung',
    body:
      'Progesteron och östrogen sjunker de sista dagarna före mens. Det är då PMS brukar märkas mest.',
    feel: ['Uppblåsthet och ömma bröst', 'Humörsvängningar och irritation', 'Sötsug', 'Finnar och sämre sömn'],
    tips: {
      Mat: [
        'Mindre salt minskar svullnaden. Mindre koffein och alkohol kan dämpa oro och ömma bröst.',
        'Sötsug? Kombinera något sött med protein eller fett, till exempel frukt och nötter, så blir blodsockret jämnare.',
      ],
      Rörelse: [
        'Rörelse frisätter endorfiner som motverkar PMS. Även en kort promenad räknas.',
        'Stretching och yinyoga kan lindra spänningar i rygg och mage.',
      ],
      Vila: ['Svalt sovrum och skärmfri sista timme hjälper när sömnen blir sämre före mens.'],
      'Må bra': [
        'Var snäll mot dig själv. Starka känslor nu är hormonella, inte ett misslyckande.',
        'Ha mensskydd och värmekudde redo.',
        'Påverkar PMS vardagen kraftigt kan det vara PMDS. Det går att behandla, så ta upp det med vården.',
      ],
    },
  },
  sen: {
    name: 'Mensen är sen',
    season: 'Väntan',
    tone: 'ljung',
    body:
      'Stress, sjukdom, resor, viktförändring, hård träning, amning och hormonella preventivmedel kan alla förskjuta ägglossningen och därmed mensen.',
    feel: ['Mensliknande känningar', 'Ömma bröst', 'Oro eller förväntan'],
    tips: {
      'Må bra': [
        'Kan du vara gravid? Ett graviditetstest är mest tillförlitligt från dagen mensen skulle ha kommit, helst på morgonurin.',
        'Negativt test men fortfarande ingen mens? Testa igen om några dagar.',
        'Har mensen uteblivit i tre månader utan graviditet, kontakta en barnmorska eller vårdcentral.',
      ],
      Vila: ['Stress kan i sig försena mensen. Försök vila och sova ordentligt.'],
    },
  },
  gravid: {
    name: 'Graviditet',
    season: 'Ny början',
    tone: 'mossa',
    body:
      'Du har loggat ett positivt graviditetstest. Kontakta en barnmorskemottagning för att boka inskrivning, oftast runt vecka 8–12.',
    feel: ['Trötthet', 'Illamående', 'Ömma bröst', 'Ökat kissbehov'],
    tips: {
      Mat: [
        'Fortsätt med folsyra, 400 mikrogram om dagen, under första tre månaderna.',
        'Undvik alkohol helt. Se också Livsmedelsverkets råd om mat under graviditeten.',
      ],
      'Må bra': ['Information om graviditet finns på 1177.'],
    },
  },
};

export const SYMPTOMS = [
  ['kramper', 'Mensvärk'],
  ['huvudvark', 'Huvudvärk'],
  ['brost', 'Ömma bröst'],
  ['uppblast', 'Uppblåst'],
  ['akne', 'Finnar'],
  ['rygg', 'Ryggvärk'],
  ['trott', 'Trött'],
  ['illamaende', 'Illamående'],
  ['sotsug', 'Sötsug'],
  ['mage', 'Orolig mage'],
  ['somn', 'Sov dåligt'],
  ['agglossningsvark', 'Ägglossningsvärk'],
  ['yrsel', 'Yrsel'],
];

export const MOODS = [
  ['glad', 'Glad'],
  ['lugn', 'Lugn'],
  ['energisk', 'Energisk'],
  ['irriterad', 'Irriterad'],
  ['nedstamd', 'Nedstämd'],
  ['orolig', 'Orolig'],
  ['kanslig', 'Känslig'],
  ['stressad', 'Stressad'],
  ['lust', 'Sexlust'],
];

export const FLOW = [
  [0, 'Ingen'],
  [1, 'Stänk'],
  [2, 'Lätt'],
  [3, 'Medel'],
  [4, 'Riklig'],
];

export const MUCUS = [
  ['torr', 'Torr'],
  ['klibbig', 'Klibbig'],
  ['kramig', 'Krämig'],
  ['vattnig', 'Vattnig'],
  ['aggvita', 'Som äggvita'],
];

export const TESTS = [
  ['neg', 'Negativt'],
  ['pos', 'Positivt'],
];

export const SEX = [
  ['skyddat', 'Skyddat'],
  ['oskyddat', 'Oskyddat'],
];

export const GOALS = {
  track: {
    label: 'Följa min cykel',
    desc: 'Se var du är i cykeln, vad som väntar och vad som hjälper.',
  },
  conceive: {
    label: 'Försöker bli gravid',
    desc: 'Lyfter fram ägglossning och dina mest fertila dagar.',
  },
  avoid: {
    label: 'Vill undvika graviditet',
    desc: 'Markerar dagar med högre risk. Appen är inte ett preventivmedel.',
  },
};

export const CONCEIVE_TIPS = [
  'Ta 400 mikrogram folsyra om dagen redan nu. Det skyddar fostrets tidiga utveckling.',
  'Sex varannan dag under det fertila fönstret räcker. Spermier lever upp till fem dagar.',
  'Ägglossningstester hittar LH-toppen. Ägglossningen sker oftast 24–36 timmar efter ett positivt test.',
  'Flytningar som påminner om äggvita betyder att du är som mest fertil.',
  'Sluta röka och avstå från alkohol. Begränsa koffein till högst ett par koppar kaffe om dagen.',
  'Har ni försökt i ett år utan graviditet, eller ett halvår om du är över 35, kan ni söka hjälp hos vården.',
];

export const AVOID_NOTE =
  'Lingon är inte ett preventivmedel. Beräkningar ur kalender och temperatur är betydligt mindre säkra än till exempel p-piller, spiral eller p-stav. En barnmorska eller ungdomsmottagning kan hjälpa dig hitta ett skydd som passar.';

export const FLAGS = {
  short: 'Dina cykler är i snitt kortare än 21 dagar.',
  long: 'Dina cykler är i snitt längre än 35 dagar.',
  irregular: 'Cykellängden varierar med mer än nio dagar.',
  longPeriod: 'Din mens varar i snitt längre än sju dagar.',
  heavy: 'Du har loggat riklig blödning i tre dagar eller fler under flera mens i rad.',
  absent: 'Det har gått mer än 90 dagar sedan din senaste loggade mens.',
};

export const REGULARITY = {
  unknown: 'Behöver minst tre cykler',
  regular: 'Regelbunden',
  variable: 'Lite varierande',
  irregular: 'Oregelbunden',
};

export const labelFor = (list, id) => list.find(([k]) => k === id)?.[1] ?? id;
