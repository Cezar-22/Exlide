// Interface text in every supported language. The Strings interface makes
// TypeScript reject a language that is missing any text.

import type { BudgetBlock } from './core/groq-budget.ts';
import type { SttErrorCode } from './adapters/stt/webspeech.ts';
import type { Lang } from './core/language.ts';
import type { MicHint } from './core/mic-check.ts';

export interface Strings {
  /** Value for <html lang>. */
  htmlLang: Lang;
  // landing
  tagline: string;
  start: string;
  info: string;
  settings: string;
  /** Static, trusted markup for the Info dialog. */
  infoHtml: string;
  // settings dialog
  settingsTitle: string;
  languageLabel: string;
  languageHint: string;
  speedLabel: string;
  speedHint: string;
  speedFast: string;
  speedNormal: string;
  speedCalm: string;
  speedCustom: (seconds: number) => string;
  modelLabel: string;
  modelHint: string;
  groqLabel: string;
  groqHint: string;
  groqModes: Record<'all' | 'notes' | 'off', string>;
  groqLimitLabel: string;
  groqLimitOption: (requests: number) => string;
  groqLimitHint: string;
  groqUsage: (requests: number, cap: number, tokens: number) => string;
  groqKeyLabel: string;
  groqKeyPlaceholder: string;
  groqKeyStatus: Record<GroqKeyState, string>;
  groqForget: string;
  cancel: string;
  save: string;
  // presentation
  /** Mic button while the mic is off / listening (tooltips; the buttons are icons). */
  mic: string;
  pause: string;
  endPresentation: string;
  previous: string;
  next: string;
  slideCounter: (index: number, total: number) => string;
  steerPlaceholder: string;
  emptyDeck: string;
  listeningOn: (device: string) => string;
  micOff: string;
  micOffRetry: string;
  steering: (note: string) => string;
  noSlidesLocal: string;
  noSlidesRemote: (provider: string) => string;
  stats: (provider: string, calls: number, changes: number) => string;
  micUnavailable: (reason: string) => string;
  micHints: Record<MicHint, string>;
  sttErrors: Record<SttErrorCode, string>;
  /** Shown once when the app runs in Edge. */
  edgeTip: string;
  /** Status line addition: today's Groq use, or why Groq is not used now. */
  groqToday: (requests: number, cap: number) => string;
  groqBlocked: Record<BudgetBlock, string>;
  writingSummary: string;
  // end of the presentation
  ended: string;
  endTitle: string;
  endBody: (slides: number) => string;
  endEmpty: string;
  pdfHint: string;
  savePdf: string;
  notNow: string;
  close: string;
}

/** What the Settings dialog says about the Groq key. */
export type GroqKeyState = 'settings' | 'env' | 'none' | 'noServer' | 'checking' | 'ok' | 'format' | 'rejected' | 'unreachable';

/** Romanian puts "de" between a number and its noun from 20 on (20 de slide-uri, but 101 slide-uri). */
function roCount(n: number, noun: string): string {
  const rest = n % 100;
  return n >= 20 && (rest === 0 || rest >= 20) ? `${n} de ${noun}` : `${n} ${noun}`;
}

const en: Strings = {
  htmlLang: 'en',
  tagline: 'Speak. Your slides follow.',
  start: 'Start',
  info: 'Info',
  settings: 'Settings',
  infoHtml: `
    <h2>How Exlide works</h2>
    <p>Exlide listens while you teach and builds the slides for you. You never prepare a deck.</p>
    <ol>
      <li>Press <strong>Start</strong> and allow the microphone.</li>
      <li>Teach normally. Your words appear at the bottom; slides follow within a few seconds.</li>
      <li>Type a short note in the box at the bottom to steer, e.g. <em>"add a slide with an exercise"</em> or <em>"skip the history"</em>.</li>
      <li>Use the arrows (or a presentation clicker) to go back and forth, and the pause button to pause the mic.</li>
      <li>Press the stop button to end the lesson. The slides stay on screen and you can save them as a PDF.</li>
    </ol>
    <p class="hint">Works best in Google Chrome (Edge also works, but recognized speech less accurately in tests). Needs an internet connection for speech recognition (the browser sends the audio to Google or Microsoft). Slides are made by an AI model running on this computer (Ollama), so lesson content stays local.</p>
    <div class="actions"><button type="button" class="primary" data-close>Got it</button></div>`,
  settingsTitle: 'Settings',
  languageLabel: 'Language / Limba',
  languageHint: 'The language you teach in. It sets speech recognition, the slides and the app text.',
  speedLabel: 'Slide updates',
  speedHint: 'How often Exlide checks what you said. Calm = fewer slide changes.',
  speedFast: 'Fast (4 s)',
  speedNormal: 'Normal (6 s)',
  speedCalm: 'Calm (8 s)',
  speedCustom: (s) => `Custom (${s} s)`,
  modelLabel: 'AI model (Ollama)',
  modelHint: 'Leave empty for the default. It must be downloaded with "ollama pull".',
  groqLabel: 'Groq assistant (optional, free)',
  groqHint: 'A stronger online model that helps the local one: it cleans up finished slides, handles typed notes and writes a summary slide at Stop.',
  groqModes: { all: 'On: polish slides, notes, summary', notes: 'Light: typed notes and summary only', off: 'Off' },
  groqLimitLabel: 'Groq requests per day',
  groqLimitOption: (n) => `At most ${n} a day`,
  groqLimitHint: 'A lesson uses about 15–25 (about 5 in Light). Exlide also stays under 90% of Groq’s daily limit and half of its per-minute limit.',
  groqUsage: (requests, cap, tokens) => `Today: ${requests} of ${cap} requests, ${tokens.toLocaleString('en')} tokens.`,
  groqKeyLabel: 'Groq API key',
  groqKeyPlaceholder: 'gsk_…',
  groqKeyStatus: {
    settings: 'A key is saved on this computer. Paste a new one to replace it.',
    env: 'Using GROQ_API_KEY from .env (development).',
    none: 'No key yet. Get a free one at console.groq.com → API Keys.',
    noServer: 'Groq works in the installed app or with npm run dev, not in a page opened as a file.',
    checking: 'Checking the key with Groq…',
    ok: 'The key works and is saved on this computer.',
    format: 'This is not a Groq key: it starts with gsk_.',
    rejected: 'Groq did not accept this key. Copy it again from console.groq.com.',
    unreachable: 'Groq could not be reached. Check the internet connection and try again.',
  },
  groqForget: 'Remove key',
  cancel: 'Cancel',
  save: 'Save',
  mic: 'Turn the mic on',
  pause: 'Pause the mic',
  endPresentation: 'End the presentation',
  previous: 'Previous slide',
  next: 'Next slide',
  slideCounter: (i, n) => `Slide ${i} of ${n}`,
  steerPlaceholder: 'Steer: e.g. skip the history',
  emptyDeck: 'Start talking. Slides will appear here.',
  listeningOn: (device) => `Listening on: ${device}`,
  micOff: 'Mic paused',
  micOffRetry: 'Mic off. Press the mic button to try again.',
  steering: (note) => `Steering: "${note}"`,
  noSlidesLocal: 'No slides yet: the AI model (Ollama) is not running. See README, "Providers".',
  noSlidesRemote: (p) => `No slides yet: ${p} is not reachable. Retrying.`,
  stats: (p, calls, changes) => `${p}: ${calls} calls, ${changes} changes`,
  micUnavailable: (reason) => `Microphone unavailable: ${reason}`,
  micHints: {
    network: 'The speech service cannot be reached. Speech recognition in Chrome/Edge needs an internet connection.',
    'no-mic-access':
      'The speech engine did not get the microphone. Close other apps using the mic (Teams, Discord, Zoom), check that the right mic is the Windows default input, then press the mic button again.',
    'sound-no-words':
      'The mic picks up sound but no words come back. Speak a full sentence close to the mic, check the language in Settings, or try another mic.',
  },
  sttErrors: {
    unsupported: 'Speech recognition needs Google Chrome (or Edge).',
    'not-allowed': 'Microphone permission denied. Allow it in the browser address bar.',
    'service-not-allowed': 'Speech recognition is blocked in this browser. Use Google Chrome (or Edge).',
    'audio-capture': 'No microphone found. Check that one is connected and set as the default input.',
    'language-not-supported': 'This language is not supported for speech recognition.',
    network: 'Speech service unreachable. Check the internet connection.',
    'start-failed': 'Speech recognition did not start. Press the mic button again.',
  },
  edgeTip: 'Tip: Exlide works best in Google Chrome. In Edge, speech is recognized less accurately. Open this page in Chrome, or install Chrome and start Exlide again.',
  groqToday: (n, cap) => ` · Groq: ${n}/${cap} today`,
  groqBlocked: {
    paused: ' · Groq: short pause (limit reached)',
    key: ' · Groq: key not accepted, check Settings',
    'day-requests': ' · Groq: done for today',
    'day-tokens': ' · Groq: done for today',
    minute: ' · Groq: waiting a moment',
  },
  writingSummary: 'Writing the summary slide…',
  ended: 'Presentation ended',
  endTitle: 'Presentation ended',
  endBody: (n) =>
    n === 1 ? 'The slide stays on screen. Save it as a PDF?' : `All ${n} slides stay on screen. Save them as a PDF?`,
  endEmpty: 'No slides were made, so there is nothing to save.',
  pdfHint: 'In the print window, pick "Save as PDF" as the printer.',
  savePdf: 'Save as PDF',
  notNow: 'Not now',
  close: 'Close',
};

const ro: Strings = {
  htmlLang: 'ro',
  tagline: 'Vorbește. Slide-urile te urmează.',
  start: 'Începe',
  info: 'Info',
  settings: 'Setări',
  infoHtml: `
    <h2>Cum funcționează Exlide</h2>
    <p>Exlide ascultă în timp ce predai și construiește slide-urile pentru tine. Nu trebuie să pregătești nimic dinainte.</p>
    <ol>
      <li>Apasă <strong>Începe</strong> și permite accesul la microfon.</li>
      <li>Predă normal. Cuvintele tale apar jos, iar slide-urile urmează în câteva secunde.</li>
      <li>Scrie o notă scurtă în căsuța de jos ca să ghidezi prezentarea, de exemplu <em>„adaugă un slide cu un exercițiu”</em> sau <em>„sari peste istorie”</em>.</li>
      <li>Folosește săgețile (sau o telecomandă de prezentare) ca să mergi înainte și înapoi, iar butonul de pauză ca să oprești microfonul pentru moment.</li>
      <li>Apasă butonul de stop ca să închei lecția. Slide-urile rămân pe ecran și le poți salva ca PDF.</li>
    </ol>
    <p class="hint">Funcționează cel mai bine în Google Chrome (merge și în Edge, dar la teste a recunoscut vorbirea mai puțin exact). Are nevoie de internet pentru recunoașterea vocii (browserul trimite sunetul la Google sau Microsoft). Slide-urile sunt create de un model AI care rulează pe acest calculator (Ollama), deci conținutul lecției rămâne local.</p>
    <div class="actions"><button type="button" class="primary" data-close>Am înțeles</button></div>`,
  settingsTitle: 'Setări',
  languageLabel: 'Language / Limba',
  languageHint: 'Limba în care predai. Schimbă recunoașterea vocii, slide-urile și textul aplicației.',
  speedLabel: 'Actualizarea slide-urilor',
  speedHint: 'Cât de des verifică Exlide ce ai spus. Calm = mai puține schimbări de slide.',
  speedFast: 'Rapid (4 s)',
  speedNormal: 'Normal (6 s)',
  speedCalm: 'Calm (8 s)',
  speedCustom: (s) => `Personalizat (${s} s)`,
  modelLabel: 'Model AI (Ollama)',
  modelHint: 'Lasă gol pentru modelul implicit. Trebuie descărcat cu „ollama pull”.',
  groqLabel: 'Asistent Groq (opțional, gratuit)',
  groqHint: 'Un model online mai puternic care îl ajută pe cel local: curăță slide-urile terminate, preia notele scrise și face un slide de rezumat la Stop.',
  groqModes: { all: 'Pornit: slide-uri, note, rezumat', notes: 'Ușor: doar note scrise și rezumat', off: 'Oprit' },
  groqLimitLabel: 'Cereri Groq pe zi',
  groqLimitOption: (n) => `Cel mult ${n} pe zi`,
  groqLimitHint: 'O lecție folosește cam 15–25 (cam 5 în modul Ușor). Exlide rămâne și sub 90% din limita zilnică Groq și sub jumătate din limita pe minut.',
  groqUsage: (requests, cap, tokens) => `Azi: ${requests} din ${cap} cereri, ${tokens.toLocaleString('ro')} tokeni.`,
  groqKeyLabel: 'Cheie API Groq',
  groqKeyPlaceholder: 'gsk_…',
  groqKeyStatus: {
    settings: 'O cheie este salvată pe acest calculator. Lipește alta ca s-o înlocuiești.',
    env: 'Se folosește GROQ_API_KEY din .env (dezvoltare).',
    none: 'Nicio cheie încă. Ia una gratuită de pe console.groq.com → API Keys.',
    noServer: 'Groq merge în aplicația instalată sau cu npm run dev, nu într-o pagină deschisă ca fișier.',
    checking: 'Se verifică cheia la Groq…',
    ok: 'Cheia funcționează și e salvată pe acest calculator.',
    format: 'Aceasta nu e o cheie Groq: începe cu gsk_.',
    rejected: 'Groq nu a acceptat cheia. Copiaz-o din nou de pe console.groq.com.',
    unreachable: 'Groq nu răspunde. Verifică conexiunea la internet și încearcă din nou.',
  },
  groqForget: 'Șterge cheia',
  cancel: 'Anulează',
  save: 'Salvează',
  mic: 'Pornește microfonul',
  pause: 'Pune microfonul pe pauză',
  endPresentation: 'Încheie prezentarea',
  previous: 'Slide-ul anterior',
  next: 'Slide-ul următor',
  slideCounter: (i, n) => `Slide-ul ${i} din ${n}`,
  steerPlaceholder: 'Ghidează: de ex. sari peste istorie',
  emptyDeck: 'Începe să vorbești. Slide-urile vor apărea aici.',
  listeningOn: (device) => `Ascult pe: ${device}`,
  micOff: 'Microfon pe pauză',
  micOffRetry: 'Microfon oprit. Apasă butonul de microfon ca să încerci din nou.',
  steering: (note) => `Notă: „${note}”`,
  noSlidesLocal: 'Încă nu apar slide-uri: modelul AI (Ollama) nu rulează. Vezi README, „Providers”.',
  noSlidesRemote: (p) => `Încă nu apar slide-uri: ${p} nu răspunde. Reîncerc.`,
  stats: (p, calls, changes) => `${p}: ${calls} cereri, ${changes} modificări`,
  micUnavailable: (reason) => `Microfon indisponibil: ${reason}`,
  micHints: {
    network: 'Serviciul de recunoaștere a vocii nu poate fi accesat. Chrome și Edge au nevoie de internet pentru asta.',
    'no-mic-access':
      'Recunoașterea vocii nu a primit microfonul. Închide alte aplicații care folosesc microfonul (Teams, Discord, Zoom), verifică în Windows că microfonul corect este cel implicit, apoi apasă din nou butonul de microfon.',
    'sound-no-words':
      'Microfonul aude sunet, dar nu se recunosc cuvinte. Spune o propoziție întreagă aproape de microfon, verifică limba din Setări sau încearcă alt microfon.',
  },
  sttErrors: {
    unsupported: 'Recunoașterea vocii funcționează doar în Google Chrome (sau Edge).',
    'not-allowed': 'Accesul la microfon a fost refuzat. Permite-l din bara de adrese a browserului.',
    'service-not-allowed': 'Recunoașterea vocii este blocată în acest browser. Folosește Google Chrome (sau Edge).',
    'audio-capture': 'Nu am găsit niciun microfon. Verifică dacă este conectat și setat ca intrare implicită.',
    'language-not-supported': 'Limba aleasă nu este suportată pentru recunoașterea vocii.',
    network: 'Serviciul de recunoaștere a vocii nu răspunde. Verifică conexiunea la internet.',
    'start-failed': 'Recunoașterea vocii nu a pornit. Apasă din nou butonul de microfon.',
  },
  edgeTip: 'Sfat: Exlide funcționează cel mai bine în Google Chrome. În Edge, vorbirea este recunoscută mai puțin exact. Deschide pagina în Chrome sau instalează Chrome și pornește din nou Exlide.',
  groqToday: (n, cap) => ` · Groq: ${n}/${cap} azi`,
  groqBlocked: {
    paused: ' · Groq: scurtă pauză (limită atinsă)',
    key: ' · Groq: cheie neacceptată, vezi Setări',
    'day-requests': ' · Groq: gata pe azi',
    'day-tokens': ' · Groq: gata pe azi',
    minute: ' · Groq: așteaptă puțin',
  },
  writingSummary: 'Se scrie slide-ul de rezumat…',
  ended: 'Prezentare încheiată',
  endTitle: 'Prezentare încheiată',
  endBody: (n) =>
    n === 1
      ? 'Slide-ul rămâne pe ecran. Vrei să-l salvezi ca PDF?'
      : `Toate cele ${roCount(n, 'slide-uri')} rămân pe ecran. Vrei să le salvezi ca PDF?`,
  endEmpty: 'Nu s-a creat niciun slide, deci nu e nimic de salvat.',
  pdfHint: 'În fereastra de imprimare, alege „Salvare ca PDF” la imprimantă.',
  savePdf: 'Salvează ca PDF',
  notNow: 'Nu acum',
  close: 'Închide',
};

export const STRINGS: Record<Lang, Strings> = { en, ro };

export function strings(lang: Lang): Strings {
  return STRINGS[lang];
}
