// "Save as PDF": lays the deck out as one 16:9 page per slide and opens the
// browser's print window, where the speaker picks "Save as PDF". No PDF
// library needed. The print layout lives in styles.css (@media print); the
// page title becomes the suggested file name. Text goes in via textContent
// because it comes from a model.

import logoUrl from '../assets/exlide-logo.png';
import type { DeckState, Slide } from '../core/deck.ts';
import { exportFileName } from '../core/export.ts';

function makePage(slide: Slide, index: number, total: number): HTMLElement {
  const page = document.createElement('section');
  page.className = 'print-slide';
  const h2 = document.createElement('h2');
  h2.textContent = slide.title;
  const ul = document.createElement('ul');
  for (const bullet of slide.bullets) {
    const li = document.createElement('li');
    li.textContent = bullet;
    ul.append(li);
  }
  const footer = document.createElement('footer');
  const brand = document.createElement('span');
  brand.className = 'print-brand';
  const mark = document.createElement('span');
  mark.className = 'brand-mark';
  mark.style.backgroundImage = `url("${logoUrl}")`;
  brand.append(mark, 'Exlide');
  const number = document.createElement('span');
  number.textContent = `${index + 1} / ${total}`;
  footer.append(brand, number);
  page.append(h2, ul, footer);
  return page;
}

export function printDeck(deck: DeckState): void {
  if (deck.slides.length === 0) return;
  const pages = document.createElement('div');
  pages.className = 'print-deck';
  pages.append(...deck.slides.map((slide, i) => makePage(slide, i, deck.slides.length)));
  document.body.append(pages);

  const previousTitle = document.title;
  document.title = exportFileName(deck, new Date());
  const cleanup = () => {
    pages.remove();
    document.title = previousTitle;
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  window.print();
}
