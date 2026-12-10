// Deck state. Immutable: every change produces a new object, so the renderer
// can diff old vs new and never sees a half-applied state.

/**
 * A stock picture beside a slide's bullets. It comes from an image service,
 * so every field is untrusted: render text with textContent, and only https
 * URLs get this far (see core/illustrator.ts).
 */
export interface SlideImage {
  /** https URL of the picture to show. */
  readonly url: string;
  readonly alt: string;
  /** Title, author and licence, shown under the picture. */
  readonly credit: string;
  /** https page of the original, for the credit. */
  readonly sourceUrl: string;
}

export interface Slide {
  readonly id: string;
  readonly title: string;
  readonly bullets: readonly string[];
  /** Set by the illustrator, never by the model's operations. */
  readonly image?: SlideImage;
}

export interface DeckState {
  readonly slides: readonly Slide[];
  /** Slide currently on screen, or null for an empty deck. */
  readonly currentId: string | null;
  /** When what is on screen last changed (navigation or content). Drives the stability rule. */
  readonly changedAt: number;
  /** Counter used to mint slide ids ("s1", "s2", ...). Never reused. */
  readonly nextSeq: number;
  /** Bumped on every effective change; equal versions mean identical decks. */
  readonly version: number;
}

export const LIMITS = {
  maxSlides: 40,
  maxBullets: 5,
  maxBulletLength: 120,
  maxTitleLength: 80,
  /** What the prompt asks for: a bullet is a short phrase of at most this many words. */
  shortBulletWords: 8,
  /** Longer than this is a copied sentence, not a note: the validator rejects it (one retry). */
  maxBulletWords: 12,
} as const;

/** Words in a bullet; symbols such as "=", "→" or "+" don't count. */
export function wordCount(text: string): number {
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

export function emptyDeck(now = 0): DeckState {
  return { slides: [], currentId: null, changedAt: now, nextSeq: 1, version: 0 };
}

export function findSlide(deck: DeckState, id: string): Slide | undefined {
  return deck.slides.find((s) => s.id === id);
}

export function currentSlide(deck: DeckState): Slide | undefined {
  return deck.currentId === null ? undefined : findSlide(deck, deck.currentId);
}
