// The Groq assistant: a stronger hosted model that helps the local model
// instead of replacing it. The local model (Qwen) stays the live director.
// The assistant only steps in where quality matters and few calls are needed:
//   - polish: when the class moves on from a slide, it checks that slide
//     against what the teacher said (speech slips, wrong numbers, long
//     bullets) and the deck takes the cleaned version, off screen;
//   - steering: typed notes (wired in the director via steeringLlm);
//   - summary: one closing slide when the lesson ends.
// Every reply is validated like model operations, and anything that fails,
// is late or is blocked by the budget is simply skipped: the lesson goes on.

import type { DebugLogger } from './debug.ts';
import type { DeckState, Slide } from './deck.ts';
import { LIMITS } from './deck.ts';
import { GroqBudgetError } from './groq-budget.ts';
import { pick } from './json.ts';
import type { Lang } from './language.ts';
import type { LlmProvider } from './providers.ts';
import type { TranscriptBuffer } from './transcript.ts';

export interface AssistantRoles {
  polish: boolean;
  steering: boolean;
  summary: boolean;
}

export const SLIDE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: { title: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } },
  required: ['title', 'bullets'],
  additionalProperties: false,
};

const LANGUAGE_NOTE: Record<Lang, string> = {
  en: '',
  ro: '\n- The lesson is in Romanian: write Romanian with correct diacritics (ă, â, î, ș, ț).',
};

export function polishSystemPrompt(lang: Lang): string {
  return `You are the editor of a live lesson's slides. A small fast model wrote this slide while the teacher spoke; you check it after the class has moved on. You get the slide and what the teacher said while it was shown (its last words may already be about the next topic: ignore those). Reply with JSON only: {"title":"...","bullets":["..."]}.
- Fix speech-recognition slips and wrong numbers or units using what the teacher said ("fifteen hundred kilograms" is 1500 kg, not 15,000 kg).
- 1 to ${LIMITS.maxBullets} bullets, each a note of at most ${LIMITS.shortBulletWords} words. Keep every point the teacher made; merge repeats.
- Formulas in plain text with symbols: a² + b² = c², F = m·a, O(log n).
- Only what the teacher said. Never add facts.
- If the slide is already good, return it unchanged.${LANGUAGE_NOTE[lang]}`;
}

export function summarySystemPrompt(lang: Lang): string {
  return `You write the closing summary slide of a lesson from its slides. Reply with JSON only: {"title":"...","bullets":["..."]}.
- Title: "Summary" in the lesson's language.
- 3 to ${LIMITS.maxBullets} bullets, each a takeaway of at most ${LIMITS.shortBulletWords} words, only from the slides.${LANGUAGE_NOTE[lang]}`;
}

export interface SlideContent {
  title: string;
  bullets: string[];
}

/** Reads {"title", "bullets"} from a reply; null if the shape is wrong. Content checks are the director's. */
export function parseSlideReply(text: string): SlideContent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    const object = /\{[\s\S]*\}/.exec(text);
    if (!object) return null;
    try {
      parsed = JSON.parse(object[0]);
    } catch {
      return null;
    }
  }
  const title = pick(parsed, 'title');
  const bullets = pick(parsed, 'bullets');
  if (typeof title !== 'string' || !Array.isArray(bullets) || !bullets.every((b) => typeof b === 'string')) return null;
  return { title: title.trim(), bullets: bullets.map((b) => b.trim()).filter((b) => b !== '') };
}

const slideJson = (slide: { title: string; bullets: readonly string[] }) =>
  JSON.stringify({ title: slide.title, bullets: slide.bullets });

export interface AssistantDeps {
  /** The Groq provider; it throws when its budget says no. */
  llm: LlmProvider;
  transcript: TranscriptBuffer;
  clock: () => number;
  logger: DebugLogger;
  language: Lang;
  roles: AssistantRoles;
  /** Director.editSlide: returns null when applied, else why not. */
  editSlide: (
    slideId: string,
    expected: SlideContent,
    next: SlideContent,
  ) => string | null;
  timeoutMs?: number;
}

/** What the teacher said while one slide was on screen, at most this many characters. */
const SPOKEN_CHARS = 1500;
/** A polish held back by the per-minute budget (or a 429 pause) is tried again later, this many times in all. */
const MAX_TRIES = 3;
const RETRY_AFTER_MS = 20_000;

interface PolishJob {
  slide: Slide;
  spoken: string;
  tries: number;
  notBefore: number;
}

export class Assistant {
  private readonly deps: AssistantDeps;
  private readonly timeoutMs: number;
  private shownSince = new Map<string, number>();
  private currentId: string | null = null;
  private readonly done = new Set<string>();
  private queue: PolishJob[] = [];
  /** Held back by the budget: back in the queue at a deck change after notBefore (core has no timers). */
  private later: PolishJob[] = [];
  private busy = false;
  private closed = false;

  constructor(deps: AssistantDeps) {
    this.deps = deps;
    this.timeoutMs = deps.timeoutMs ?? 20_000;
  }

  /** Watches deck snapshots: a slide the class has left gets polished once. */
  consider(deck: DeckState): Promise<void> {
    if (this.closed || !this.deps.roles.polish) return Promise.resolve();
    const now = this.deps.clock();
    const due = this.later.filter((job) => job.notBefore <= now);
    this.later = this.later.filter((job) => job.notBefore > now);
    this.queue.push(...due);
    if (deck.currentId !== this.currentId) {
      const left = this.currentId === null ? undefined : deck.slides.find((s) => s.id === this.currentId);
      if (left && !this.done.has(left.id) && left.bullets.length >= 2) {
        const spoken = this.deps.transcript.textBetween(this.shownSince.get(left.id) ?? 0, now, SPOKEN_CHARS);
        this.done.add(left.id);
        this.queue.push({ slide: left, spoken, tries: 0, notBefore: now });
      }
      this.currentId = deck.currentId;
      if (deck.currentId !== null) this.shownSince.set(deck.currentId, now);
    }
    return this.run();
  }

  /** The lesson ended: queued polishing is dropped (the deck is frozen). */
  close(): void {
    this.closed = true;
    this.queue = [];
    this.later = [];
  }

  /** A closing summary slide for the whole deck, or null (role off, too few slides, error, budget). */
  async summary(deck: DeckState): Promise<SlideContent | null> {
    if (!this.deps.roles.summary || deck.slides.length < 2) return null;
    const user = `SLIDES: ${JSON.stringify(deck.slides.map((s) => ({ title: s.title, bullets: s.bullets })))}`;
    try {
      this.deps.logger.log('assistant.request', { for: 'summary' });
      const raw = await this.ask(summarySystemPrompt(this.deps.language), user);
      const content = parseSlideReply(raw);
      if (!content) this.deps.logger.log('assistant.skip', { for: 'summary', reason: 'reply not a slide', raw });
      return content;
    } catch (error) {
      this.deps.logger.log('assistant.skip', { for: 'summary', reason: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  private async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while (!this.closed) {
        const next = this.queue.shift();
        if (!next) break;
        await this.polish(next);
      }
    } finally {
      this.busy = false;
    }
  }

  private async polish(job: PolishJob): Promise<void> {
    const { slide, spoken } = job;
    const { logger } = this.deps;
    const user = `SLIDE: ${slideJson(slide)}\nTEACHER SAID: ${JSON.stringify(spoken)}`;
    let raw: string;
    try {
      logger.log('assistant.request', { for: 'polish', slide: slide.id });
      raw = await this.ask(polishSystemPrompt(this.deps.language), user);
    } catch (error) {
      const wait = error instanceof GroqBudgetError && (error.reason === 'minute' || error.reason === 'paused');
      const tries = job.tries + 1;
      if (wait && tries < MAX_TRIES && !this.closed) {
        this.later.push({ ...job, tries, notBefore: this.deps.clock() + RETRY_AFTER_MS });
        logger.log('assistant.skip', { for: 'polish', slide: slide.id, reason: `${error.message}, trying again later` });
        return;
      }
      logger.log('assistant.skip', { for: 'polish', slide: slide.id, reason: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (this.closed) return;
    const content = parseSlideReply(raw);
    if (!content) {
      logger.log('assistant.skip', { for: 'polish', slide: slide.id, reason: 'reply not a slide', raw });
      return;
    }
    // A polish may merge repeats, but never drop half of what was said.
    if (content.bullets.length < Math.ceil(slide.bullets.length / 2)) {
      logger.log('assistant.skip', { for: 'polish', slide: slide.id, reason: 'dropped too many bullets', raw });
      return;
    }
    const expected = { title: slide.title, bullets: [...slide.bullets] };
    const refused = this.deps.editSlide(slide.id, expected, content);
    if (refused === null) logger.log('assistant.applied', { slide: slide.id, before: expected, after: content });
    else logger.log('assistant.skip', { for: 'polish', slide: slide.id, reason: refused });
  }

  private ask(system: string, user: string): Promise<string> {
    return this.deps.llm.complete({
      system,
      user,
      jsonSchema: SLIDE_SCHEMA,
      temperature: 0.2,
      maxTokens: 900,
      timeoutMs: this.timeoutMs,
    });
  }
}
