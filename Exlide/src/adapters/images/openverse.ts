// Openverse (openverse.org): a free search over openly licensed images
// (Flickr, Wikimedia Commons, museums). No API key; anonymous limits are
// 100 searches a minute and 1000 a day, far above one search per slide.
// CORS allows browser calls. Only the 2-4 search words leave the laptop.
// mature=false drops results flagged as sensitive. Pictures load from
// Openverse's own 500 px thumbnail service.

import { pick } from '../../core/json.ts';
import type { ImageCandidate, ImageSearchProvider } from '../../core/providers.ts';

export const OPENVERSE_URL = 'https://api.openverse.org/v1/images/';

export interface OpenverseOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const size = (value: unknown): number | null => (typeof value === 'number' && value > 0 ? value : null);

/** "by-nc" + "2.0" -> "CC BY-NC 2.0"; cc0 and pdm get their usual names. */
export function licenseName(license: string, version: string): string {
  const code = license.toLowerCase();
  if (code === '') return '';
  if (code === 'cc0') return 'CC0';
  if (code === 'pdm') return 'Public Domain';
  return `CC ${code.toUpperCase()}${version === '' ? '' : ` ${version}`}`;
}

/** Reads one search result of unknown shape; null if it has no picture. */
export function toCandidate(raw: unknown): ImageCandidate | null {
  const url = text(pick(raw, 'thumbnail')) || text(pick(raw, 'url'));
  if (url === '') return null;
  const tags = pick(raw, 'tags');
  return {
    url,
    title: text(pick(raw, 'title')),
    tags: Array.isArray(tags) ? tags.map((tag) => text(pick(tag, 'name'))).filter((name) => name !== '') : [],
    creator: text(pick(raw, 'creator')),
    license: licenseName(text(pick(raw, 'license')), text(pick(raw, 'license_version'))),
    sourceUrl: text(pick(raw, 'foreign_landing_url')),
    width: size(pick(raw, 'width')),
    height: size(pick(raw, 'height')),
  };
}

export class OpenverseProvider implements ImageSearchProvider {
  readonly name = 'Openverse';
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenverseOptions = {}) {
    this.baseUrl = options.baseUrl ?? OPENVERSE_URL;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async search(query: string): Promise<ImageCandidate[]> {
    const params = new URLSearchParams({ q: query, page_size: '20', mature: 'false' });
    const response = await this.fetchImpl(`${this.baseUrl}?${params.toString()}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`Openverse answered ${response.status}`);
    const results = pick(await response.json(), 'results');
    if (!Array.isArray(results)) throw new Error('Openverse sent no results list');
    return results.map(toCandidate).filter((c): c is ImageCandidate => c !== null);
  }
}
