// Shown when the speaker presses Stop: the slides stay on screen, and this
// asks whether to save them as a PDF. Reopened by the "Save as PDF" button
// that replaces Stop afterwards.

import logoUrl from '../assets/exlide-logo.png';
import type { Strings } from '../i18n.ts';

const MARKUP = `
  <form method="dialog">
    <img class="end-logo" alt="" width="816" height="816" />
    <h2></h2>
    <p class="end-body"></p>
    <p class="hint"></p>
    <div class="actions">
      <button type="submit" value="cancel" class="later"></button>
      <button type="submit" value="save" class="primary"></button>
    </div>
  </form>
`;

function requireChild<T extends Element>(parent: ParentNode, selector: string, type: new () => T): T {
  const el = parent.querySelector(selector);
  if (!(el instanceof type)) throw new Error(`end dialog: ${selector} missing`);
  return el;
}

export class EndDialog {
  private readonly dialog: HTMLDialogElement;
  private onSave: () => void = () => undefined;

  constructor(host: HTMLElement) {
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'end-dialog';
    this.dialog.innerHTML = MARKUP;
    requireChild(this.dialog, '.end-logo', HTMLImageElement).src = logoUrl;
    host.append(this.dialog);
    this.dialog.addEventListener('close', () => {
      // The dialog is already closed here, so it is not in the printout.
      if (this.dialog.returnValue === 'save') this.onSave();
    });
  }

  open(t: Strings, slideCount: number, onSave: () => void): void {
    this.onSave = onSave;
    const empty = slideCount === 0;
    requireChild(this.dialog, 'h2', HTMLHeadingElement).textContent = t.endTitle;
    requireChild(this.dialog, '.end-body', HTMLParagraphElement).textContent = empty ? t.endEmpty : t.endBody(slideCount);
    const hint = requireChild(this.dialog, '.hint', HTMLParagraphElement);
    hint.textContent = t.pdfHint;
    hint.hidden = empty;
    const later = requireChild(this.dialog, '.later', HTMLButtonElement);
    later.textContent = empty ? t.close : t.notNow;
    const save = requireChild(this.dialog, '.primary', HTMLButtonElement);
    save.textContent = t.savePdf;
    save.hidden = empty;
    this.dialog.returnValue = '';
    this.dialog.showModal();
    (empty ? later : save).focus();
  }
}
