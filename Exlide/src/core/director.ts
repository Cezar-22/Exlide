// The slide director. On each tick it may send the transcript window, the
// deck and any steering note to the LLM, then validates the reply, applies
// the stability rules and updates the deck. It never runs two calls at once.
// Timing (when to tick) is driven from outside so this stays platform-free.

import type { DebugLogger } from './debug.ts';
import type { Lang } from './language.ts';
import { emptyDeck, type DeckState, type SlideImage } from './deck.ts';
import { DIRECTOR_REPLY_SCHEMA } from './json-schema.ts';
import type { Operation } from './operations.ts';
import {
  buildDirectorUserPrompt,
  buildRetryUserPrompt,
  coveredSummary,
  DIRECTOR_SYSTEM_PROMPT,
} from './prompts.ts';
import type { LlmProvider, LlmRequest } from './providers.ts';
import { applyOperation, applyOperations, editSlide, navigate, setImage } from './reducer.ts';
import { parseModelOutput, validateOperation, validateOperations, type DroppedOperation } from './schema.ts';
import { applyStability, DEFAULT_STABILITY, dwellRemaining, type StabilityOptions } from './stability.ts';
import type { TranscriptBuffer } from './transcript.ts';

export interface DirectorOptions {
  stability: StabilityOptions;
  /** Characters of recent transcript sent per call. Small = fewer tokens, less latency. */
  maxTranscriptChars: number;
  /** Lesson language; slides are written in it. */
  language: Lang;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}

export const DEFAULT_DIRECTOR_OPTIONS: DirectorOptions = {
  stability: DEFAULT_STABILITY,
  maxTranscriptChars: 1200,
  language: 'en',
  temperature: 0.2,
  maxTokens: 500,
  timeoutMs: 20_000,
};

export interface DirectorStats {
  ticks: number;
  calls: number;
  skippedBusy: number;
  skippedIdle: number;
  skippedDwell: number;
  retries: number;
  fallbacks: number;
  errors: number;
  validOps: number;
  droppedOps: number;
  heldOps: number;
  appliedOps: number;
  noChangeReplies: number;
  latenciesMs: number[];
}

export type TickOutcome =
  | 'closed'
  | 'skipped-busy'
  | 'skipped-idle'
  | 'skipped-dwell'
  | 'no-change'
  | 'changed'
  | 'held'
  | 'fallback'
  | 'error';

export interface DirectorDeps {
  llm: LlmProvider;
  /**
   * Optional stronger model for typed steering notes (the Groq assistant).
   * If it fails or its budget says no, the note goes to `llm` instead.
   */
  steeringLlm?: LlmProvider | null;
  transcript: TranscriptBuffer;
  clock: () => number;
  logger: DebugLogger;
  options?: Partial<DirectorOptions>;
  initialDeck?: DeckState;
}

interface Attempt {
  ops: Operation[];
  dropped: DroppedOperation[];
  /** Set when the reply should be retried (unparseable or nothing valid in it). */
  failure: string | null;
  raw: string;
}

function emptyStats(): DirectorStats {
  return {
    ticks: 0,
    calls: 0,
    skippedBusy: 0,
    skippedIdle: 0,
    skippedDwell: 0,
    retries: 0,
    fallbacks: 0,
    errors: 0,
    validOps: 0,
    droppedOps: 0,
    heldOps: 0,
    appliedOps: 0,
    noChangeReplies: 0,
    latenciesMs: [],
  };
}

export class Director {
  private readonly deps: DirectorDeps;
  private readonly options: DirectorOptions;
  private readonly listeners = new Set<(deck: DeckState) => void>();
  private currentDeck: DeckState;
  private busy = false;
  private closed = false;
  private pendingSteering: string[] = [];
  private closingSlideAdded = false;
  private lastTranscriptVersion: number;
  readonly stats: DirectorStats = emptyStats();

  constructor(deps: DirectorDeps) {
    this.deps = deps;
    this.options = { ...DEFAULT_DIRECTOR_OPTIONS, ...deps.options };
    this.currentDeck = deps.initialDeck ?? emptyDeck(deps.clock());
    this.lastTranscriptVersion = deps.transcript.version;
  }

  get deck(): DeckState {
    return this.currentDeck;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  get hasPendingSteering(): boolean {
    return this.pendingSteering.length > 0;
  }

  onDeckChange(listener: (deck: DeckState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Queues a typed steering note. It is sent on the next tick and overrides stability. */
  steer(note: string): void {
    const trimmed = note.replace(/\s+/g, ' ').trim();
    if (trimmed !== '') this.pendingSteering.push(trimmed);
  }

  /** Speaker navigation (previous / next buttons). Restarts the stability dwell. */
  navigate(delta: number): DeckState {
    this.publish(navigate(this.currentDeck, delta, this.deps.clock()));
    return this.currentDeck;
  }

  /** A picture from the illustrator. Ignored once the session is closed: a stopped deck stays as it is. */
  setImage(slideId: string, image: SlideImage): void {
    if (!this.closed) this.publish(setImage(this.currentDeck, slideId, image));
  }

  /**
   * The assistant's polished version of a slide. Applied only if the slide
   * still reads exactly as `expected` (nothing changed it meanwhile), is not
   * on screen (nothing rewrites itself in front of the class), and the new
   * content passes the same validation as model operations. Not after close().
   */
  editSlide(
    slideId: string,
    expected: { title: string; bullets: readonly string[] },
    next: { title: string; bullets: readonly string[] },
  ): string | null {
    if (this.closed) return 'session ended';
    const slide = this.currentDeck.slides.find((s) => s.id === slideId);
    if (!slide) return 'slide is gone';
    if (slide.title !== expected.title || slide.bullets.join('\n') !== expected.bullets.join('\n')) {
      return 'slide changed meanwhile';
    }
    if (this.currentDeck.currentId === slideId) return 'slide is on screen';
    const bullets = validateOperation({ op: 'update_bullets', slide: slideId, bullets: next.bullets }, this.currentDeck);
    if (!bullets.ok) return bullets.error;
    const title = validateOperation({ op: 'set_title', slide: slideId, title: next.title }, this.currentDeck);
    if (!title.ok) return title.error;
    if (bullets.value.op !== 'update_bullets' || title.value.op !== 'set_title') return 'unexpected operation';
    this.publish(editSlide(this.currentDeck, slideId, title.value.title, bullets.value.bullets));
    return null;
  }

  /** One closing slide (the assistant's lesson summary), allowed once after close(). Shown at the end. */
  addClosingSlide(title: string, bullets: readonly string[]): string | null {
    if (!this.closed) return 'session still running';
    if (this.closingSlideAdded) return 'already added';
    const last = this.currentDeck.slides.at(-1);
    const raw = { op: 'add_slide', title, bullets, ...(last ? { after: last.id } : {}) };
    const checked = validateOperation(raw, this.currentDeck);
    if (!checked.ok) return checked.error;
    this.closingSlideAdded = true;
    this.publish(applyOperation(this.currentDeck, checked.value, this.deps.clock()));
    return null;
  }

  /** Milliseconds until the stability rule lets the director change the deck. */
  dwellRemaining(): number {
    return dwellRemaining(this.currentDeck, this.deps.clock(), this.options.stability);
  }

  /** Ends the session: no more calls, and a reply still in flight is discarded. Navigation still works. */
  close(): void {
    this.closed = true;
  }

  async tick(): Promise<TickOutcome> {
    const { transcript, logger } = this.deps;
    if (this.closed) return 'closed';
    this.stats.ticks += 1;
    if (this.busy) {
      this.stats.skippedBusy += 1;
      logger.log('director.skip', { reason: 'previous call still running' });
      return 'skipped-busy';
    }

    const steering = this.pendingSteering.length > 0 ? this.pendingSteering.join(' / ') : null;
    if (steering === null) {
      if (transcript.version === this.lastTranscriptVersion) {
        this.stats.skippedIdle += 1;
        return 'skipped-idle';
      }
      if (this.dwellRemaining() > 0) {
        this.stats.skippedDwell += 1;
        return 'skipped-dwell';
      }
    }

    this.busy = true;
    const steeringCount = this.pendingSteering.length;
    const transcriptVersion = transcript.version;
    try {
      const outcome = await this.direct(steering, this.lastTranscriptVersion);
      // Only consume what this call actually saw; notes typed meanwhile wait for the next tick.
      this.pendingSteering = this.pendingSteering.slice(steeringCount);
      this.lastTranscriptVersion = transcriptVersion;
      return outcome;
    } catch (error) {
      this.stats.errors += 1;
      logger.log('director.error', { error: error instanceof Error ? error.message : String(error) });
      return 'error';
    } finally {
      this.busy = false;
    }
  }

  private async direct(steering: string | null, seenVersion: number): Promise<TickOutcome> {
    const { transcript, clock, logger } = this.deps;
    transcript.prune(clock());
    transcript.summary = coveredSummary(this.currentDeck);
    const deckAtCall = this.currentDeck;
    const { earlier, latest } = transcript.splitSince(seenVersion, this.options.maxTranscriptChars);
    const userPrompt = buildDirectorUserPrompt({
      deck: deckAtCall,
      earlier,
      latest,
      summary: transcript.summary,
      steering,
      language: this.options.language,
    });

    // Typed notes go to the stronger assistant model when there is one; the local model covers for it.
    let llm = this.deps.llm;
    let attempt: Attempt;
    const helper = steering !== null ? this.deps.steeringLlm : null;
    if (helper) {
      try {
        attempt = await this.attempt(userPrompt, deckAtCall, helper);
        llm = helper;
      } catch (error) {
        logger.log('assistant.skip', { for: 'steering', reason: error instanceof Error ? error.message : String(error) });
        attempt = await this.attempt(userPrompt, deckAtCall, llm);
      }
    } else {
      attempt = await this.attempt(userPrompt, deckAtCall, llm);
    }
    if (attempt.failure !== null) {
      this.stats.retries += 1;
      logger.log('director.retry', { error: attempt.failure, raw: attempt.raw });
      const retryPrompt = buildRetryUserPrompt(userPrompt, attempt.raw, attempt.failure);
      try {
        attempt = await this.attempt(retryPrompt, deckAtCall, llm);
      } catch (error) {
        if (llm === this.deps.llm) throw error;
        logger.log('assistant.skip', { for: 'steering retry', reason: error instanceof Error ? error.message : String(error) });
        attempt = await this.attempt(retryPrompt, deckAtCall, this.deps.llm);
      }
      if (attempt.failure !== null) {
        this.stats.fallbacks += 1;
        logger.log('director.fallback', { error: attempt.failure, raw: attempt.raw });
        return 'fallback';
      }
    }

    if (this.closed) return 'closed';
    const changes = attempt.ops.filter((op) => op.op !== 'no_change');
    if (changes.length === 0) {
      this.stats.noChangeReplies += 1;
      return 'no-change';
    }

    const now = clock();
    const stable = applyStability(changes, this.currentDeck, now, this.options.stability, steering);
    this.stats.heldOps += stable.held.length;
    for (const held of stable.held) logger.log('op.held', { op: held.op, reason: held.reason });
    if (stable.allowed.length === 0) return 'held';

    // Re-validate against the live deck in case it changed while the model was thinking.
    const report = validateOperations(stable.allowed, this.currentDeck);
    for (const d of report.dropped) logger.log('op.dropped', { ...d });
    const next = applyOperations(this.currentDeck, report.valid, now);
    this.stats.appliedOps += report.valid.length;
    if (next === this.currentDeck) return 'no-change';
    this.publish(next);
    return 'changed';
  }

  private publish(next: DeckState): void {
    if (next === this.currentDeck) return;
    this.currentDeck = next;
    for (const listener of this.listeners) listener(next);
  }

  private async attempt(userPrompt: string, deck: DeckState, llm: LlmProvider): Promise<Attempt> {
    const { logger } = this.deps;
    const request: LlmRequest = {
      system: DIRECTOR_SYSTEM_PROMPT,
      user: userPrompt,
      jsonSchema: DIRECTOR_REPLY_SCHEMA,
      temperature: this.options.temperature,
      maxTokens: this.options.maxTokens,
      timeoutMs: this.options.timeoutMs,
    };
    this.stats.calls += 1;
    logger.log('director.request', { provider: llm.name, user: userPrompt });
    const started = Date.now(); // wall time, even when replay simulates the clock
    const raw = await llm.complete(request);
    this.stats.latenciesMs.push(Date.now() - started);
    logger.log('director.response', { raw });

    const parsed = parseModelOutput(raw);
    if (!parsed.ok) return { ops: [], dropped: [], failure: parsed.error, raw };
    const report = validateOperations(parsed.value, deck);
    this.stats.validOps += report.valid.length;
    this.stats.droppedOps += report.dropped.length;
    for (const d of report.dropped) logger.log('op.dropped', { ...d });
    const failure =
      report.valid.length === 0 && report.dropped.length > 0
        ? report.dropped.map((d) => d.error).join('; ')
        : null;
    return { ops: report.valid, dropped: report.dropped, failure, raw };
  }
}
