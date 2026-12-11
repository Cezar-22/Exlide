import { createImageProvider } from './adapters/images/index.ts';
import { forgetGroqKey, GroqProvider, groqKeyStatus, saveGroqKey } from './adapters/llm/groq.ts';
import { createLlmProvider } from './adapters/llm/index.ts';
import { createSttProvider } from './adapters/stt/index.ts';
import { isSttErrorCode } from './adapters/stt/webspeech.ts';
import { readConfig, type AppConfig } from './config.ts';
import { emptyDeck, type DeckState } from './core/deck.ts';
import { GroqBudget } from './core/groq-budget.ts';
import { langOf } from './core/language.ts';
import { micCheckEvent, micCheckHint, micCheckLevel, micCheckResult, newMicCheck } from './core/mic-check.ts';
import { applyOperations } from './core/reducer.ts';
import { validateOperations } from './core/schema.ts';
import { strings, type Strings } from './i18n.ts';
import {
  applySettings,
  browserStore,
  defaultSettings,
  groqRoles,
  loadGroqUsage,
  loadSettings,
  saveGroqUsage,
  saveSettings,
} from './settings.ts';
import { browserKind } from './ui/browser.ts';
import { CaptionBar } from './ui/caption.ts';
import { Controls } from './ui/controls.ts';
import { createConsoleDebugLogger } from './ui/debug-console.ts';
import { DeckView } from './ui/deck-view.ts';
import { DEMO_OPERATIONS } from './ui/demo.ts';
import { EndDialog } from './ui/end-dialog.ts';
import { mountLanding } from './ui/landing.ts';
import { startMicLevel, type MicLevel } from './ui/mic-level.ts';
import { mountPastePanel } from './ui/paste-panel.ts';
import { printDeck } from './ui/print-deck.ts';
import { Session, type SessionAssistant, type SessionStatus } from './ui/session.ts';
import './ui/styles.css';

const baseConfig = readConfig(__EXLIDE_ENV__);
const debug = createConsoleDebugLogger(baseConfig.debug);
const store = browserStore();
let settings = loadSettings(store, defaultSettings(baseConfig));

function requireElement<T extends Element>(selector: string, type: new () => T): T {
  const el = document.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`${selector} missing from the page`);
  return el;
}

const root = requireElement('#app', HTMLDivElement);
root.innerHTML = `
  <main class="stage" aria-live="polite"></main>
  <footer class="control-bar"></footer>
`;
const stage = requireElement('.stage', HTMLElement);
const controls = new Controls(requireElement('.control-bar', HTMLElement), strings(langOf(settings.sttLang)));
const setStatus = (text: string) => controls.setStatus(text);

/** Puts the presentation controls into the lesson language. */
function applyPresentationText(t: Strings): void {
  controls.applyText(t);
  document.documentElement.lang = t.htmlLang;
}

/** Today's Groq use, or why Groq is not used now; appended to the status line. */
let groqNote = '';

function statusText(t: Strings, s: SessionStatus): string {
  if (s.kind === 'llm-unreachable') return s.local ? t.noSlidesLocal : t.noSlidesRemote(s.provider);
  return t.stats(s.provider, s.calls, s.changes) + groqNote;
}

/**
 * The Groq assistant for this lesson: only when switched on in Settings and
 * the local server has a key. Otherwise the local model works alone.
 */
async function createAssistant(config: AppConfig, t: Strings): Promise<SessionAssistant | null> {
  const roles = groqRoles(settings.groqMode);
  if (!roles) return null;
  const key = await groqKeyStatus();
  if (key !== 'settings' && key !== 'env') {
    debug.log('assistant.skip', { for: 'lesson', reason: key === null ? 'no Exlide server' : 'no Groq key' });
    return null;
  }
  const budget = new GroqBudget({ dailyRequestCap: settings.groqDailyRequests, now: () => Date.now(), saved: loadGroqUsage(store) });
  const llm = new GroqProvider({
    model: config.groqModel,
    budget,
    onUsage: (b) => {
      saveGroqUsage(store, b.saved);
      const view = b.view();
      groqNote = view.block ? t.groqBlocked[view.block] : t.groqToday(view.requests, view.requestCap);
    },
  });
  const view = budget.view();
  groqNote = view.block ? t.groqBlocked[view.block] : t.groqToday(view.requests, view.requestCap);
  return { llm, roles };
}

/** Builds the slide view. reveal.js needs a visible container, so call this once #app is shown. */
async function createView(t: Strings): Promise<{ view: DeckView; caption: CaptionBar }> {
  applyPresentationText(t);
  const view = new DeckView(stage, t.emptyDeck); // clears the stage, so create it before the caption
  await view.init();
  return { view, caption: new CaptionBar(stage) };
}

/** Step 2 demo: a fixed op list through the real validator and reducer. */
async function playDemo(view: DeckView, stepMs: number): Promise<void> {
  let deck: DeckState = emptyDeck(Date.now());
  for (const batch of DEMO_OPERATIONS) {
    const report = validateOperations(batch, deck);
    for (const dropped of report.dropped) debug.log('op.dropped', { ...dropped });
    deck = applyOperations(deck, report.valid, Date.now());
    view.render(deck);
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
}

async function startSession(config: AppConfig, view: DeckView, t: Strings): Promise<Session | null> {
  try {
    const assistant = await createAssistant(config, t);
    const session = new Session({
      llm: createLlmProvider(config),
      assistant,
      images: createImageProvider(config),
      view,
      logger: debug,
      intervalMs: config.directorIntervalMs,
      language: langOf(config.sttLang),
      onStatus: (s) => setStatus(statusText(t, s)),
    });
    const { steerForm, steerInput } = controls;
    steerInput.disabled = false;
    steerForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const note = steerInput.value.trim();
      if (note === '' || steerInput.disabled) return;
      session.steer(note);
      steerInput.value = '';
      setStatus(t.steering(note));
    });
    mountNavigation(session);
    return session;
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error));
    return null;
  }
}

// Previous / next: the buttons, plus arrow keys and PageUp / PageDown (what presentation clickers send).
const NAV_KEYS: Readonly<Record<string, number>> = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 };

function mountNavigation(session: Session): void {
  session.director.onDeckChange((deck) => controls.showDeck(deck));
  controls.showDeck(session.director.deck);
  controls.prev.addEventListener('click', () => session.navigate(-1));
  controls.next.addEventListener('click', () => session.navigate(1));
  document.addEventListener('keydown', (event) => {
    const delta = NAV_KEYS[event.key];
    if (delta === undefined || root.hidden || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    session.navigate(delta);
  });
}

interface MicControl {
  /** Mic on / off (pause and resume). */
  toggle(): Promise<void>;
  /** Mic off for good (Stop). */
  end(): void;
}

/** Stop: freezes the slides as they are, turns the mic off and offers a PDF. Stop then becomes "Save as PDF". */
function mountEnd(session: Session, t: Strings, mic: MicControl | null, caption: CaptionBar): void {
  const dialog = new EndDialog(root);
  let ended = false;
  controls.end.disabled = false;
  controls.end.addEventListener('click', async () => {
    if (!ended) {
      ended = true;
      mic?.end();
      session.end();
      caption.clear();
      controls.setEnded();
      if (session.writesSummary) {
        // The Groq assistant adds a closing summary slide; at most a few seconds, then the dialog opens anyway.
        controls.end.disabled = true;
        setStatus(t.writingSummary);
        await session.addSummary();
        controls.end.disabled = false;
      }
      setStatus(t.ended);
    }
    dialog.open(t, session.director.deck.slides.length, () => void printDeck(session.director.deck));
  });
}

/** Live mode: the mic button pauses and resumes speech recognition and the director. */
function mountMic(config: AppConfig, session: Session, caption: CaptionBar, t: Strings): MicControl {
  const { mic } = controls;
  let check = newMicCheck(Date.now());
  let checkTimer: ReturnType<typeof setInterval> | null = null;
  const stt = createSttProvider(config, (event) => {
    debug.log('stt.state', { event });
    check = micCheckEvent(check, event);
  });
  let level: MicLevel | null = null;
  let on = false;
  let ended = false;

  const setLevel = (value: number) => {
    mic.style.setProperty('--level', value.toFixed(3));
    check = micCheckLevel(check, value, Date.now());
  };
  const setOn = (value: boolean) => {
    on = value;
    controls.setMicOn(value);
    if (checkTimer !== null) clearInterval(checkTimer);
    checkTimer = null;
    if (value) {
      check = newMicCheck(Date.now());
      checkTimer = setInterval(() => {
        const hint = micCheckHint(check, Date.now());
        if (hint !== null) caption.hint(t.micHints[hint]);
      }, 1000);
    } else {
      level?.stop();
      level = null;
      mic.style.setProperty('--level', '0');
      session.stop();
    }
  };

  stt.onSegment((segment) => {
    session.addSegment(segment);
    check = micCheckResult(check);
    caption.speech(segment.text, segment.isFinal);
  });
  stt.onStateChange((state, detail) => {
    debug.log('stt.state', { state, detail });
    if (state === 'error' && !ended) {
      caption.hint(isSttErrorCode(detail) ? t.sttErrors[detail] : t.sttErrors['start-failed']);
      stt.stop();
      setOn(false);
      setStatus(t.micOffRetry);
    }
  });

  const toggle = async (): Promise<void> => {
    if (ended) return;
    if (on) {
      stt.stop();
      setOn(false);
      caption.clear();
      setStatus(t.micOff);
      return;
    }
    let started: MicLevel;
    try {
      started = await startMicLevel(setLevel); // also triggers the permission prompt
    } catch (error) {
      caption.hint(t.micUnavailable(error instanceof Error ? error.message : String(error)));
      return;
    }
    if (ended) {
      started.stop(); // Stop was pressed while the permission prompt was open
      return;
    }
    level = started;
    setStatus(t.listeningOn(started.deviceLabel));
    setOn(true);
    session.start();
    await stt.start();
  };

  const end = (): void => {
    ended = true;
    if (on) stt.stop();
    setOn(false);
  };

  if (!stt.isSupported()) {
    caption.hint(t.sttErrors.unsupported);
    return { toggle: () => Promise.resolve(), end };
  }
  mic.disabled = false;
  mic.addEventListener('click', () => void toggle());
  return { toggle, end };
}

const params = new URLSearchParams(location.search);
const envStrings = strings(langOf(settings.sttLang));
if (params.has('demo')) {
  const { view } = await createView(envStrings);
  void playDemo(view, Number(params.get('demo')) || 2000);
} else if (params.has('paste')) {
  const pasteConfig = applySettings(baseConfig, settings);
  const { view, caption } = await createView(envStrings);
  const session = await startSession(pasteConfig, view, envStrings);
  if (session) {
    mountPastePanel(stage, session, Number(params.get('paste')) || 1);
    mountEnd(session, envStrings, null, caption);
  }
} else {
  // Normal use: landing page first; Start opens the presentation and turns the mic on.
  root.hidden = true;
  let started = false;
  const landing = mountLanding({
    settings,
    version: __EXLIDE_VERSION__,
    groq: {
      keyStatus: () => groqKeyStatus(),
      saveKey: (key) => saveGroqKey(key),
      forgetKey: () => forgetGroqKey(),
      usage: (dailyCap) => {
        const view = new GroqBudget({ dailyRequestCap: dailyCap, now: () => Date.now(), saved: loadGroqUsage(store) }).view();
        return { requests: view.requests, cap: view.requestCap, tokens: view.tokens };
      },
    },
    onSaveSettings: (next) => {
      settings = next;
      if (!saveSettings(store, next)) debug.log('stt.error', { error: 'settings could not be saved in this browser' });
    },
    onStart: async () => {
      if (started) return;
      started = true;
      const config = applySettings(baseConfig, settings);
      const t = strings(langOf(config.sttLang));
      root.hidden = false;
      const { view, caption } = await createView(t);
      const session = await startSession(config, view, t);
      landing.hide();
      if (!session) return;
      const mic = mountMic(config, session, caption, t);
      mountEnd(session, t, mic, caption);
      // Edge recognized speech worse than Chrome in real lessons. The tip goes away with the first words;
      // set before the mic starts so a mic problem hint still replaces it.
      if (browserKind(navigator.userAgent) === 'edge') caption.hint(t.edgeTip);
      await mic.toggle(); // same click as Start, so the mic permission prompt appears right away
    },
  });
}
