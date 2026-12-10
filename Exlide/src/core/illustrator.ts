// The illustrator: puts a fitting stock picture on a slide once it has at
// least 3 bullets. The model only picks a short English search phrase, or ""
// when no photo would help (formulas, code, definitions). The 3-bullet rule,
// one picture per slide, one try per slide and the relevance check are code,
// so a weak model cannot break them. It runs beside the director and never
// blocks it; a picture never restarts the stability dwell.

import type { DebugLogger } from './debug.ts';
import type { DeckState, Slide, SlideImage } from './deck.ts';
import { pick } from './json.ts';
import type { ImageCandidate, ImageSearchProvider, LlmProvider } from './providers.ts';

export const IMAGE_QUERY_SYSTEM_PROMPT = `You pick a stock photo for one slide of a lesson. Reply with JSON only: {"query":"..."}.
- query: 2 to 4 English words for something real that a photo can show and that the slide is about. Write English even when the slide is in another language.
- When no photo would help, reply {"query":""}. That is the right answer for formulas, calculations, definitions, code, algorithms, homework and abstract ideas.

Examples:
Slide "Batteries for homes" (stores midday surplus, powers the evening): {"query":"home battery storage"}
Slide "Newton's first law" (inertia, bus brakes, body lurches forward): {"query":"bus passengers braking"}
Slide "Pythagorean theorem" (a² + b² = c², hypotenuse is the longest side): {"query":""}`;

/** Strict-mode JSON schema for the reply (providers' structured output). */
export const IMAGE_QUERY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: { query: { type: 'string' } },
  required: ['query'],
  additionalProperties: false,
};

export interface IllustratorOptions {
  /** A slide gets a picture only once it has this many bullets. */
  minBullets: number;
  timeoutMs: number;
  /** After a network or model error, wait this long before trying again. */
  retryAfterMs: number;
}

export const DEFAULT_ILLUSTRATOR_OPTIONS: IllustratorOptions = {
  minBullets: 3,
  timeoutMs: 15_000,
  retryAfterMs: 30_000,
};

const MAX_QUERY_WORDS = 5;
const MIN_WIDTH = 300;
const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'its', 'his', 'her', 'their', 'your', 'our', 'this', 'that']);

export function buildImageQueryPrompt(slide: Slide): string {
  return `SLIDE: ${JSON.stringify({ title: slide.title, bullets: slide.bullets })}`;
}

/** The model's search phrase, cleaned to plain words; null means no picture (or an unusable reply). */
export function parseImageQuery(text: string): string | null {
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
  const query = pick(parsed, 'query');
  if (typeof query !== 'string') return null;
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word !== '' && word !== '-');
  return words.length === 0 ? null : words.slice(0, MAX_QUERY_WORDS).join(' ');
}

/** Lowercase content words, plural "s" dropped, so "Panels" matches "panel". */
function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word))
    .map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word));
}

/** How many of the search words the picture's title and tags mention. */
export function relevance(query: string, candidate: ImageCandidate): number {
  const described = [candidate.title, ...candidate.tags].join(' ').toLowerCase();
  const words = new Set(keywords(described));
  // Tags are often run together ("solarpanels"), so longer words also count as substrings.
  return keywords(query).filter((word) => words.has(word) || (word.length >= 4 && described.includes(word))).length;
}

const isHttps = (url: string) => /^https:\/\/[^\s"'<>\\]+$/i.test(url);

/**
 * The best result that is clearly about the search phrase: it must mention
 * at least two of its words (one for a one-word phrase). null = no picture.
 */
export function pickImage(query: string, candidates: readonly ImageCandidate[]): ImageCandidate | null {
  const needed = Math.min(2, keywords(query).length);
  if (needed === 0) return null;
  let best: ImageCandidate | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    if (!isHttps(candidate.url) || (candidate.width !== null && candidate.width < MIN_WIDTH)) continue;
    const matched = relevance(query, candidate);
    if (matched < needed) continue;
    const landscape = candidate.width !== null && candidate.height !== null && candidate.width >= candidate.height;
    const score = matched * 10 + (landscape ? 1 : 0);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function creditLine(candidate: ImageCandidate, service: string): string {
  const title = candidate.title.trim() === '' ? 'Photo' : `"${clip(candidate.title.trim(), 60)}"`;
  const creator = candidate.creator.trim() === '' ? '' : ` by ${clip(candidate.creator.trim(), 40)}`;
  const license = candidate.license.trim() === '' ? '' : `, ${candidate.license.trim()}`;
  return `${title}${creator}${license}, via ${service}`;
}

export function toSlideImage(candidate: ImageCandidate, query: string, service: string): SlideImage {
  return {
    url: candidate.url,
    alt: clip(candidate.title.trim() === '' ? query : candidate.title.trim(), 120),
    credit: creditLine(candidate, service),
    sourceUrl: isHttps(candidate.sourceUrl) ? candidate.sourceUrl : candidate.url,
  };
}

export interface IllustratorDeps {
  llm: LlmProvider;
  images: ImageSearchProvider;
  logger: DebugLogger;
  clock: () => number;
  /** Called with a picture for a slide (Director.setImage). */
  onImage: (slideId: string, image: SlideImage) => void;
  options?: Partial<IllustratorOptions>;
}

export class Illustrator {
  private readonly deps: IllustratorDeps;
  private readonly options: IllustratorOptions;
  /** Slides already looked at (with or without a picture found). Each slide gets one try. */
  private readonly tried = new Set<string>();
  private latest: DeckState | null = null;
  private busy = false;
  private closed = false;
  private pausedUntil = 0;

  constructor(deps: IllustratorDeps) {
    this.deps = deps;
    this.options = { ...DEFAULT_ILLUSTRATOR_OPTIONS, ...deps.options };
  }

  /** Looks at a new deck snapshot. One lookup at a time; the next waiting slide follows. */
  consider(deck: DeckState): Promise<void> {
    this.latest = deck;
    return this.run();
  }

  /** Stops for good (the lesson ended). A lookup in flight is dropped. */
  close(): void {
    this.closed = true;
  }

  private nextSlide(): Slide | undefined {
    const deck = this.latest;
    if (!deck) return undefined;
    const waiting = (slide: Slide) =>
      slide.image === undefined && slide.bullets.length >= this.options.minBullets && !this.tried.has(slide.id);
    // The slide on screen first, then the others in deck order.
    return deck.slides.find((s) => s.id === deck.currentId && waiting(s)) ?? deck.slides.find(waiting);
  }

  private async run(): Promise<void> {
    if (this.busy || this.closed || this.deps.clock() < this.pausedUntil) return;
    const slide = this.nextSlide();
    if (!slide) return;
    this.busy = true;
    this.tried.add(slide.id);
    try {
      await this.illustrate(slide);
    } catch (error) {
      this.tried.delete(slide.id); // a network or model problem, not a "no": try again later
      this.pausedUntil = this.deps.clock() + this.options.retryAfterMs;
      this.deps.logger.log('image.error', { slide: slide.id, error: error instanceof Error ? error.message : String(error) });
    } finally {
      this.busy = false;
    }
    await this.run();
  }

  private async illustrate(slide: Slide): Promise<void> {
    const { llm, images, logger } = this.deps;
    const raw = await llm.complete({
      system: IMAGE_QUERY_SYSTEM_PROMPT,
      user: buildImageQueryPrompt(slide),
      jsonSchema: IMAGE_QUERY_SCHEMA,
      temperature: 0,
      maxTokens: 40,
      timeoutMs: this.options.timeoutMs,
    });
    const query = parseImageQuery(raw);
    if (query === null) {
      logger.log('image.none', { slide: slide.id, reason: 'no photo fits', raw });
      return;
    }
    logger.log('image.query', { slide: slide.id, query });
    const best = pickImage(query, await images.search(query));
    if (best === null) {
      logger.log('image.none', { slide: slide.id, reason: 'no relevant result', query });
      return;
    }
    if (this.closed) return;
    logger.log('image.chosen', { slide: slide.id, query, title: best.title, url: best.url });
    this.deps.onImage(slide.id, toSlideImage(best, query, images.name));
  }
}
