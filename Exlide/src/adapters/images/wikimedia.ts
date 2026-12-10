// Wikimedia Commons (commons.wikimedia.org): free search over freely licensed
// photos. No API key, and CORS allows browser calls with origin=*. Answers
// in about a second. Only the 2-4 search words leave the laptop. Commons has
// no safe-search switch, so the illustrator's school filter (core) and its
// relevance check both apply. Pictures load as 960 px thumbnails (a size
// Wikimedia serves as standard) and are credited with author and licence.

import { pick } from '../../core/json.ts';
import type { ImageCandidate, ImageSearchProvider } from '../../core/providers.ts';

export const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
const THUMB_WIDTH = '960';

export interface WikimediaOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const size = (value: unknown): number | null => (typeof value === 'number' && value > 0 ? value : null);

/** Commons metadata values can hold HTML (links in the author field): keep the text. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const meta = (info: unknown, field: string) => plainText(text(pick(info, 'extmetadata', field, 'value')));

/** "File:Solar panels on a roof.jpg" -> "Solar panels on a roof". */
function fileTitle(title: string): string {
  return title.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ');
}

/** Reads one search result page of unknown shape; null if it has no picture. */
export function toCandidate(page: unknown): ImageCandidate | null {
  const info: unknown = pick(page, 'imageinfo', 0);
  const url = text(pick(info, 'thumburl')) || text(pick(info, 'url'));
  if (url === '') return null;
  return {
    url,
    title: meta(info, 'ObjectName') || fileTitle(text(pick(page, 'title'))),
    tags: meta(info, 'Categories').split('|').map((c) => c.trim()).filter((c) => c !== ''),
    creator: meta(info, 'Artist'),
    license: meta(info, 'LicenseShortName'),
    sourceUrl: text(pick(info, 'descriptionurl')),
    width: size(pick(info, 'width')),
    height: size(pick(info, 'height')),
  };
}

const rank = (page: unknown): number => {
  const index = pick(page, 'index');
  return typeof index === 'number' ? index : Number.MAX_SAFE_INTEGER;
};

export class WikimediaProvider implements ImageSearchProvider {
  readonly name = 'Wikimedia Commons';
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: WikimediaOptions = {}) {
    this.baseUrl = options.baseUrl ?? COMMONS_API_URL;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async search(query: string): Promise<ImageCandidate[]> {
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      origin: '*',
      generator: 'search',
      gsrnamespace: '6', // files
      gsrlimit: '20',
      gsrsearch: `${query} filetype:bitmap`, // photos, not PDFs, audio or video
      prop: 'imageinfo',
      iiprop: 'url|size|extmetadata',
      iiurlwidth: THUMB_WIDTH,
      iiextmetadatafilter: 'ObjectName|Artist|LicenseShortName|Categories',
    });
    const response = await this.fetchImpl(`${this.baseUrl}?${params.toString()}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) throw new Error(`Wikimedia Commons answered ${response.status}`);
    const body: unknown = await response.json();
    const error = pick(body, 'error', 'info');
    if (typeof error === 'string') throw new Error(`Wikimedia Commons: ${error}`);
    const pages = pick(body, 'query', 'pages');
    if (!Array.isArray(pages)) return []; // no results: Commons leaves out "query"
    return [...pages]
      .sort((a, b) => rank(a) - rank(b))
      .map(toCandidate)
      .filter((c): c is ImageCandidate => c !== null);
  }
}
