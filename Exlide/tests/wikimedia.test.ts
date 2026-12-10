import { describe, expect, it } from 'vitest';
import { plainText, toCandidate, WikimediaProvider } from '../src/adapters/images/wikimedia.ts';

const page = (index: number, title: string, extra: Record<string, unknown> = {}) => ({
  pageid: index,
  title: `File:${title}.jpg`,
  index,
  imageinfo: [
    {
      width: 3000,
      height: 2000,
      thumburl: `https://upload.wikimedia.org/thumb/${index}/960px-a.jpg`,
      url: `https://upload.wikimedia.org/${index}/a.jpg`,
      descriptionurl: `https://commons.wikimedia.org/wiki/File:${index}.jpg`,
      extmetadata: {
        ObjectName: { value: title },
        Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Ana">Ana &amp; Ion</a>' },
        LicenseShortName: { value: 'CC BY-SA 4.0' },
        Categories: { value: 'Solar cells|Roofs' },
      },
      ...extra,
    },
  ],
});

function fakeFetch(body: unknown, status = 200) {
  const urls: string[] = [];
  const impl: typeof fetch = (input) => {
    urls.push(String(input));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { urls, impl };
}

describe('Wikimedia Commons adapter', () => {
  it('keeps the text of HTML metadata', () => {
    expect(plainText('<a href="x">Ana &amp; Ion</a>  <b>Pop</b>')).toBe('Ana & Ion Pop');
  });

  it('reads a result: thumbnail, title, categories as tags, author, licence', () => {
    expect(toCandidate(page(1, 'Solar panels on a roof'))).toEqual({
      url: 'https://upload.wikimedia.org/thumb/1/960px-a.jpg',
      title: 'Solar panels on a roof',
      tags: ['Solar cells', 'Roofs'],
      creator: 'Ana & Ion',
      license: 'CC BY-SA 4.0',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:1.jpg',
      width: 3000,
      height: 2000,
    });
    expect(toCandidate({ title: 'File:Wind_turbine_2.jpg', imageinfo: [{ url: 'https://u/a.jpg' }] })?.title).toBe('Wind turbine 2');
    expect(toCandidate({ title: 'File:x.jpg' })).toBeNull();
  });

  it('searches photos only, in Commons rank order', async () => {
    const ok = fakeFetch({ query: { pages: [page(2, 'Second'), page(1, 'First')] } });
    const results = await new WikimediaProvider({ fetchImpl: ok.impl }).search('solar panels roof');
    expect(results.map((r) => r.title)).toEqual(['First', 'Second']);
    const params = new URL(ok.urls[0] ?? '').searchParams;
    expect(params.get('gsrsearch')).toBe('solar panels roof filetype:bitmap');
    expect(params.get('origin')).toBe('*');
    expect(params.get('iiurlwidth')).toBe('960');
  });

  it('no results is an empty list; errors throw', async () => {
    expect(await new WikimediaProvider({ fetchImpl: fakeFetch({ batchcomplete: true }).impl }).search('x')).toEqual([]);
    await expect(new WikimediaProvider({ fetchImpl: fakeFetch({}, 503).impl }).search('x')).rejects.toThrow('503');
    await expect(
      new WikimediaProvider({ fetchImpl: fakeFetch({ error: { info: 'bad request' } }).impl }).search('x'),
    ).rejects.toThrow('bad request');
  });
});
