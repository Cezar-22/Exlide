import { describe, expect, it } from 'vitest';
import { emptyDeck } from '../src/core/deck.ts';
import { exportFileName } from '../src/core/export.ts';
import { applyOperation } from '../src/core/reducer.ts';

const DAY = new Date(2026, 11, 7);

describe('exportFileName', () => {
  it('uses the first slide title and the date', () => {
    const deck = applyOperation(emptyDeck(0), { op: 'add_slide', title: 'Legea lui Newton', bullets: [] }, 0);
    expect(exportFileName(deck, DAY)).toBe('Exlide - Legea lui Newton - 2026-12-07');
  });

  it('removes characters Windows does not allow in file names', () => {
    const deck = applyOperation(emptyDeck(0), { op: 'add_slide', title: 'F = m·a: "why?" / <proof>', bullets: [] }, 0);
    expect(exportFileName(deck, DAY)).toBe('Exlide - F = m·a why proof - 2026-12-07');
  });

  it('falls back to the date for an empty deck', () => {
    expect(exportFileName(emptyDeck(0), DAY)).toBe('Exlide - 2026-12-07');
  });
});
