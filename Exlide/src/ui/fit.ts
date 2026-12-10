// Keeps slide content inside the slide. The model is asked for short bullets
// and the validator rejects copied sentences, but titles can still wrap and a
// picture takes half the width, so as a last guarantee the text shrinks in
// small steps until everything fits. Nothing is ever cut off.

/** Smallest text size, as a share of the normal size. Below this a slide is hard to read from the back. */
export const MIN_FIT_SCALE = 0.6;
const STEP = 0.05;

export interface Scalable {
  style: { fontSize: string };
}

/**
 * Resets `target`'s font size, then lowers it in steps until `fits()` says
 * yes or the minimum is reached. Returns the scale used (1 = unchanged).
 */
export function shrinkToFit(target: Scalable, fits: () => boolean, min = MIN_FIT_SCALE): number {
  target.style.fontSize = '';
  let scale = 1;
  while (!fits() && scale - STEP >= min - 1e-9) {
    scale = Math.round((scale - STEP) * 100) / 100;
    target.style.fontSize = `${scale}em`;
  }
  return scale;
}
