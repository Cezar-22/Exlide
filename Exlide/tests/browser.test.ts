import { describe, expect, it } from 'vitest';
import { browserKind } from '../src/ui/browser.ts';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('browserKind', () => {
  it('tells Chrome, Edge and the rest apart', () => {
    expect(browserKind(CHROME)).toBe('chrome');
    expect(browserKind(`${CHROME} Edg/143.0.0.0`)).toBe('edge');
    expect(browserKind(`${CHROME} OPR/120.0.0.0`)).toBe('other');
    expect(browserKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe('other');
  });
});
