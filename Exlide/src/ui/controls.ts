// Presentation control bar: logo, mic (pause / resume), stop, steering input,
// previous / next with a slide counter, status line. Compact icon buttons;
// their names live in tooltips and aria-labels, in the lesson language.
// Only static markup goes through innerHTML.

import logoUrl from '../assets/exlide-logo.png';
import type { DeckState } from '../core/deck.ts';
import type { Strings } from '../i18n.ts';

// Lucide icons (ISC licence), inlined like the landing page's.
const svg = (body: string) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON_PREV = svg('<path d="m15 18-6-6 6-6"/>');
const ICON_NEXT = svg('<path d="m9 18 6-6-6-6"/>');
const ICON_MIC = svg('<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>');
const ICON_PAUSE = svg('<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>');
const ICON_STOP = svg('<rect x="5" y="5" width="14" height="14" rx="2"/>');
const ICON_PDF = svg(
  '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/>',
);

const MARKUP = `
  <div class="brand" aria-hidden="true"><span class="brand-mark"></span><span class="brand-name">E<b>x</b>lide</span></div>
  <div class="control-group">
    <button class="icon-btn mic" type="button" aria-pressed="false" disabled></button>
    <button class="icon-btn end" type="button" disabled></button>
  </div>
  <form class="steer-form"><input class="steer" type="text" disabled /></form>
  <div class="control-group nav">
    <button class="icon-btn prev" type="button" disabled>${ICON_PREV}</button>
    <span class="counter" aria-live="polite">0 / 0</span>
    <button class="icon-btn next" type="button" disabled>${ICON_NEXT}</button>
  </div>
  <span class="status" role="status"></span>
`;

function requireChild<T extends Element>(parent: ParentNode, selector: string, type: new () => T): T {
  const el = parent.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`controls: ${selector} missing`);
  return el;
}

function label(button: HTMLButtonElement, text: string): void {
  button.title = text;
  button.setAttribute('aria-label', text);
}

export class Controls {
  readonly mic: HTMLButtonElement;
  readonly end: HTMLButtonElement;
  readonly prev: HTMLButtonElement;
  readonly next: HTMLButtonElement;
  readonly steerForm: HTMLFormElement;
  readonly steerInput: HTMLInputElement;
  private readonly counter: HTMLSpanElement;
  private readonly status: HTMLSpanElement;
  private t: Strings;
  private micOn = false;
  private ended = false;

  constructor(footer: HTMLElement, t: Strings) {
    footer.innerHTML = MARKUP;
    requireChild(footer, '.brand-mark', HTMLSpanElement).style.backgroundImage = `url("${logoUrl}")`;
    this.mic = requireChild(footer, '.mic', HTMLButtonElement);
    this.end = requireChild(footer, '.end', HTMLButtonElement);
    this.prev = requireChild(footer, '.prev', HTMLButtonElement);
    this.next = requireChild(footer, '.next', HTMLButtonElement);
    this.steerForm = requireChild(footer, '.steer-form', HTMLFormElement);
    this.steerInput = requireChild(footer, '.steer', HTMLInputElement);
    this.counter = requireChild(footer, '.counter', HTMLSpanElement);
    this.status = requireChild(footer, '.status', HTMLSpanElement);
    this.t = t;
    this.applyText(t);
  }

  /** Puts every label and tooltip into the lesson language. */
  applyText(t: Strings): void {
    this.t = t;
    label(this.prev, t.previous);
    label(this.next, t.next);
    this.steerInput.placeholder = t.steerPlaceholder;
    this.setMicOn(this.micOn);
    this.renderEnd();
  }

  setStatus(text: string): void {
    this.status.textContent = text;
  }

  /** Listening shows a pause icon on green; paused / off shows the mic icon. */
  setMicOn(on: boolean): void {
    this.micOn = on;
    this.mic.setAttribute('aria-pressed', String(on));
    this.mic.innerHTML = on ? ICON_PAUSE : ICON_MIC;
    label(this.mic, on ? this.t.pause : this.t.mic);
  }

  /** Slide counter and the enabled state of previous / next. */
  showDeck(deck: DeckState): void {
    const index = deck.slides.findIndex((s) => s.id === deck.currentId);
    const total = deck.slides.length;
    this.counter.textContent = `${index + 1} / ${total}`;
    this.counter.title = this.t.slideCounter(index + 1, total);
    this.prev.disabled = index <= 0;
    this.next.disabled = index === -1 || index >= total - 1;
  }

  /** After Stop: mic and steering are off for good; the stop button turns into "Save as PDF". */
  setEnded(): void {
    this.ended = true;
    this.setMicOn(false);
    this.mic.disabled = true;
    this.steerInput.disabled = true;
    this.steerInput.value = '';
    this.renderEnd();
  }

  private renderEnd(): void {
    this.end.innerHTML = this.ended ? ICON_PDF : ICON_STOP;
    this.end.classList.toggle('ended', this.ended);
    label(this.end, this.ended ? this.t.savePdf : this.t.endPresentation);
  }
}
