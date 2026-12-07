// Naming for exported decks. Pure, so it is shared by every platform.

import type { DeckState } from './deck.ts';

/** Characters Windows (and most systems) do not allow in file names. */
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]+/g;

/** "Exlide - <first slide title> - 2026-12-07", the suggested PDF file name (no extension). */
export function exportFileName(deck: DeckState, date: Date): string {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const title = (deck.slides[0]?.title ?? '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return title === '' ? `Exlide - ${day}` : `Exlide - ${title} - ${day}`;
}
