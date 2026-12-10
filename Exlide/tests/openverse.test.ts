import { describe, expect, it } from 'vitest';
import { licenseName, OpenverseProvider, toCandidate } from '../src/adapters/images/openverse.ts';

const RESULT = {
  title: 'Solar Panel Roof',
  url: 'https://live.staticflickr.com/83/281686121_31c8c02af2.jpg',
  thumbnail: 'https://api.openverse.org/v1/images/6945f922/thumb/',
  license: 'by',
  license_version: '2.0',
  creator: 'carlos.a.martinez',
  tags: [{ name: 'panel' }, { name: 'roof' }, { nope: 1 }],
  foreign_landing_url: 'https://www.flickr.com/photos/88573703@N00/281686121',
  width: 500,
  height: 375,
};

/** A fetch stand-in that records the URL and answers with `body`. */
function fakeFetch(body: unknown, status = 200) {
  const urls: string[] = [];
  const impl: typeof fetch = (input) => {
    urls.push(String(input));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { urls, impl };
}

describe('Openverse adapter', () => {
  it('names licences the usual way', () => {
    expect(licenseName('by-nc-sa', '4.0')).toBe('CC BY-NC-SA 4.0');
    expect(licenseName('cc0', '1.0')).toBe('CC0');
    expect(licenseName('pdm', '')).toBe('Public Domain');
    expect(licenseName('', '')).toBe('');
  });

  it('reads a result, preferring the thumbnail, and skips ones without a picture', () => {
    expect(toCandidate(RESULT)).toEqual({
      url: 'https://api.openverse.org/v1/images/6945f922/thumb/',
      title: 'Solar Panel Roof',
      tags: ['panel', 'roof'],
      creator: 'carlos.a.martinez',
      license: 'CC BY 2.0',
      sourceUrl: 'https://www.flickr.com/photos/88573703@N00/281686121',
      width: 500,
      height: 375,
    });
    expect(toCandidate({ title: 'no picture' })).toBeNull();
    expect(toCandidate('junk')).toBeNull();
  });

  it('searches with the safe filter and throws on errors', async () => {
    const ok = fakeFetch({ results: [RESULT, { title: 'x' }] });
    const results = await new OpenverseProvider({ fetchImpl: ok.impl }).search('solar panels roof');
    expect(results).toHaveLength(1);
    expect(ok.urls[0]).toBe('https://api.openverse.org/v1/images/?q=solar+panels+roof&page_size=20&mature=false');

    await expect(new OpenverseProvider({ fetchImpl: fakeFetch({}, 504).impl }).search('x')).rejects.toThrow('504');
    await expect(new OpenverseProvider({ fetchImpl: fakeFetch({ detail: 'x' }).impl }).search('x')).rejects.toThrow('no results');
  });
});
