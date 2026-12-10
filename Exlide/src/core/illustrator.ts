// The illustrator: puts a fitting stock picture on a slide once it has at
// least 3 bullets. The model picks a short English search phrase, or ""
// when no photo would help (formulas, code, definitions), and at the end says
// yes or no to the best result's title; both are tiny JSON replies. The 3-bullet rule,
// one picture per slide, one try per slide and the relevance check are code,
// so a weak model cannot break them. It runs beside the director and never
// blocks it; a picture never restarts the stability dwell.

import type { DebugLogger } from './debug.ts';
import type { DeckState, Slide, SlideImage } from './deck.ts';
import { pick } from './json.ts';
import type { ImageCandidate, ImageSearchProvider, LlmProvider } from './providers.ts';

export const IMAGE_QUERY_SYSTEM_PROMPT = `You pick a stock photo for one slide of a lesson. Reply with JSON only: {"query":"..."}.
- query: 2 to 4 English words for something real that a photo can show and that the slide is about. Write English even when the slide is in another language.
- When no photo would help, reply {"query":""}. That is the right answer for formulas, calculations, exercises, definitions, code, algorithms, homework, summaries and abstract ideas.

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

export const IMAGE_CHECK_SYSTEM_PROMPT = `You check a stock picture for one slide of a lesson. You see the slide and the picture's title. Reply with JSON only: {"fits":true} when the picture clearly shows something the slide is about, otherwise {"fits":false}. When unsure, false.

Examples:
Slide "Third law: action and reaction" (a rocket pushes gas down, the gas pushes the rocket up). Picture "Gas mask, rocket Fortepan 73535": {"fits":false}
Slide "Binary search" (look at the middle element, halve the sorted list). Picture "Binary Search Example": {"fits":true}`;

export const IMAGE_CHECK_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: { fits: { type: 'boolean' } },
  required: ['fits'],
  additionalProperties: false,
};

/** How many of the best results the model may look at per search. */
const MAX_CHECKS = 2;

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
/** Words too vague to show that a picture fits ("objects in motion" matched a motion detector). */
const VAGUE = new Set(['object', 'thing', 'item', 'stuff', 'concept', 'idea', 'example', 'picture', 'image', 'photo', 'interaction', 'process', 'people', 'person', 'function', 'type', 'kind', 'comparison', 'calculation', 'setup', 'overview']);

export function buildImageQueryPrompt(slide: Slide): string {
  return `SLIDE: ${JSON.stringify({ title: slide.title, bullets: slide.bullets })}`;
}

export function buildImageCheckPrompt(slide: Slide, candidate: ImageCandidate): string {
  return `${buildImageQueryPrompt(slide)}\nPICTURE: ${JSON.stringify(candidate.title)}`;
}

/** The model's yes/no; anything unclear is a no. */
export function parseFits(text: string): boolean {
  const match = /"fits"\s*:\s*(true|false)/.exec(text);
  return match?.[1] === 'true';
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

/** Plural "s" dropped, so "Panels" matches "panel". */
const stem = (word: string) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

/** Lowercase content words, stemmed. */
function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word))
    .map(stem);
}

/**
 * What to send to the image service: the phrase without filler and vague
 * words (services such as Commons need every word to match, so "inverter
 * function and types" finds nothing), then, for 3+ words, its first two.
 * A phrase that shrinks to one word was mostly vague ("objects in motion"
 * would match a motion detector), so it gets no search at all.
 */
export function searchPhrases(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word) && !VAGUE.has(stem(word)));
  if (words.length === 0 || (words.length === 1 && keywords(query).length > 1)) return [];
  const phrases = [words.join(' ')];
  if (words.length >= 3) phrases.push(words.slice(0, 2).join(' '));
  return phrases;
}

/** The search words that can show a picture fits (vague ones left out). */
function searchWords(query: string): string[] {
  return keywords(query).filter((word) => !VAGUE.has(word));
}

/** Search words found in `text`. Tags are often run together ("solarpanels"), so longer words also count as substrings. */
function matches(words: readonly string[], text: string): string[] {
  const lower = text.toLowerCase();
  const present = new Set(keywords(lower));
  return words.filter((word) => present.has(word) || (word.length >= 4 && lower.includes(word)));
}

/** How many of the search words the picture's title and tags mention. */
export function relevance(query: string, candidate: ImageCandidate): number {
  return matches(searchWords(query), [candidate.title, ...candidate.tags].join(' ')).length;
}

const isHttps = (url: string) => /^https:\/\/[^\s"'<>\\]+$/i.test(url);

/** Words that keep a picture out of a classroom, matched at word starts in its title and tags. */
const NOT_FOR_SCHOOL = /\b(?:nud(?:e|ity|ism)|naked|sex|erotic|porn|nsfw|genital|penis|vagina|breast|topless|lingerie|fetish|gore|corpse|dead bod)/i;

/** Some services have no safe-search switch (Wikimedia Commons), so every result is checked. */
export function isSchoolSafe(candidate: ImageCandidate): boolean {
  return !NOT_FOR_SCHOOL.test([candidate.title, ...candidate.tags].join(' | '));
}

/**
 * The best result that is clearly about the search phrase, or null (no
 * picture). Its title and tags must mention at least two of the search words
 * (a one-word search: that word), and its title at least one of them: broad
 * categories alone ("Right triangles") let unrelated diagrams through. A
 * search left with fewer than two clear words ("objects in motion") is too
 * vague. Never a picture already on another slide (`used` URLs). Best first.
 */
export function rankImages(
  query: string,
  candidates: readonly ImageCandidate[],
  used: ReadonlySet<string> = new Set(),
): ImageCandidate[] {
  const words = searchWords(query);
  const needed = keywords(query).length === 1 ? 1 : 2;
  if (words.length < needed) return [];
  const scored: Array<{ candidate: ImageCandidate; score: number }> = [];
  for (const candidate of candidates) {
    if (!isHttps(candidate.url) || !isSchoolSafe(candidate) || used.has(candidate.url)) continue;
    if (candidate.width !== null && candidate.width < MIN_WIDTH) continue;
    const inTitle = matches(words, candidate.title).length;
    const matched = relevance(query, candidate);
    if (inTitle === 0 || matched < needed) continue;
    const landscape = candidate.width !== null && candidate.height !== null && candidate.width >= candidate.height;
    scored.push({ candidate, score: matched * 10 + inTitle * 2 + (landscape ? 1 : 0) });
  }
  // Stable sort: equal scores keep the service's own relevance order.
  return scored.sort((a, b) => b.score - a.score).map((entry) => entry.candidate);
}

/** The best result (see rankImages), or null for no picture. */
export function pickImage(
  query: string,
  candidates: readonly ImageCandidate[],
  used: ReadonlySet<string> = new Set(),
): ImageCandidate | null {
  return rankImages(query, candidates, used)[0] ?? null;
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
    const used = new Set(this.latest?.slides.flatMap((s) => (s.image ? [s.image.url] : [])) ?? []);
    for (const phrase of searchPhrases(query)) {
      logger.log('image.query', { slide: slide.id, query: phrase });
      const ranked = rankImages(phrase, await images.search(phrase), used);
      for (const candidate of ranked.slice(0, MAX_CHECKS)) {
        if (this.closed) return;
        if (!(await this.fits(slide, candidate))) {
          logger.log('image.none', { slide: slide.id, reason: 'model said it does not fit', title: candidate.title });
          continue;
        }
        if (this.closed) return;
        logger.log('image.chosen', { slide: slide.id, query: phrase, title: candidate.title, url: candidate.url });
        this.deps.onImage(slide.id, toSlideImage(candidate, phrase, images.name));
        return;
      }
    }
    logger.log('image.none', { slide: slide.id, reason: 'no relevant result', query });
  }

  private async fits(slide: Slide, candidate: ImageCandidate): Promise<boolean> {
    const raw = await this.deps.llm.complete({
      system: IMAGE_CHECK_SYSTEM_PROMPT,
      user: buildImageCheckPrompt(slide, candidate),
      jsonSchema: IMAGE_CHECK_SCHEMA,
      temperature: 0,
      maxTokens: 20,
      timeoutMs: this.options.timeoutMs,
    });
    return parseFits(raw);
  }
}
