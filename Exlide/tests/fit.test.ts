import { describe, expect, it } from 'vitest';
import { MIN_FIT_SCALE, shrinkToFit } from '../src/ui/fit.ts';

/** Fake element whose content height follows its font size. */
function box(contentAtFullSize: number) {
  const el = { style: { fontSize: '' } };
  const height = () => contentAtFullSize * (el.style.fontSize === '' ? 1 : parseFloat(el.style.fontSize));
  return { el, height };
}

describe('shrinkToFit', () => {
  it('leaves content that fits alone and clears an old size', () => {
    const { el, height } = box(500);
    el.style.fontSize = '0.7em';
    expect(shrinkToFit(el, () => height() <= 700)).toBe(1);
    expect(el.style.fontSize).toBe('');
  });

  it('shrinks in steps until the content fits', () => {
    const { el, height } = box(900);
    expect(shrinkToFit(el, () => height() <= 700)).toBe(0.75);
    expect(el.style.fontSize).toBe('0.75em');
  });

  it('stops at the minimum size', () => {
    const { el, height } = box(5000);
    expect(shrinkToFit(el, () => height() <= 700)).toBe(MIN_FIT_SCALE);
    expect(el.style.fontSize).toBe(`${MIN_FIT_SCALE}em`);
  });
});
