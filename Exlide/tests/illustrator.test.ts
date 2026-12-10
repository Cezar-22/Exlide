import { describe, expect, it } from 'vitest';
import { MockLlmProvider } from '../src/adapters/llm/mock.ts';
import { silentLogger } from '../src/core/debug.ts';
import { emptyDeck, type DeckState, type SlideImage } from '../src/core/deck.ts';
import {
  creditLine,
  IMAGE_QUERY_SCHEMA,
  Illustrator,
  parseImageQuery,
  pickImage,
  relevance,
} from '../src/core/illustrator.ts';
import type { ImageCandidate, ImageSearchProvider } from '../src/core/providers.ts';
import { applyOperations } from '../src/core/reducer.ts';

function photo(title: string, tags: string[] = [], extra: Partial<ImageCandidate> = {}): ImageCandidate {
  return {
    url: `https://img.example/${encodeURIComponent(title)}.jpg`,
    title,
    tags,
    creator: 'Ana Pop',
    license: 'CC BY 2.0',
    sourceUrl: 'https://img.example/page',
    width: 1024,
    height: 683,
    ...extra,
  };
}

/** Fake image service: returns `results` and records the queries. */
function fakeImages(results: ImageCandidate[] | Error): ImageSearchProvider & { queries: string[] } {
  const queries: string[] = [];
  return {
    name: 'Openverse',
    queries,
    search: (query) => {
      queries.push(query);
      return results instanceof Error ? Promise.reject(results) : Promise.resolve(results);
    },
  };
}

function deckWith(slides: Array<{ title: string; bullets: string[] }>): DeckState {
  return applyOperations(emptyDeck(0), slides.map((s) => ({ op: 'add_slide' as const, ...s })), 0);
}

const SOLAR = { title: 'Solar panels', bullets: ['Most are monocrystalline', 'About 400 W each', 'Face south'] };

function setup(script: Array<string | Error>, images: ReturnType<typeof fakeImages>) {
  const clock = { now: 0 };
  const llm = new MockLlmProvider(script, '{"query":""}');
  const placed: Array<{ slideId: string; image: SlideImage }> = [];
  const illustrator = new Illustrator({
    llm,
    images,
    logger: silentLogger,
    clock: () => clock.now,
    onImage: (slideId, image) => placed.push({ slideId, image }),
  });
  return { clock, llm, placed, illustrator };
}

describe('parseImageQuery', () => {
  it('cleans the phrase and treats empty as "no picture"', () => {
    expect(parseImageQuery('{"query":"Solar Panels, roof!"}')).toBe('solar panels roof');
    expect(parseImageQuery('{"query":""}')).toBeNull();
    expect(parseImageQuery('Sure: {"query":"apple tree"}')).toBe('apple tree');
    expect(parseImageQuery('not json')).toBeNull();
    expect(parseImageQuery('{"query":42}')).toBeNull();
    expect(parseImageQuery('{"query":"one two three four five six seven"}')).toBe('one two three four five');
  });
});

describe('pickImage', () => {
  it('needs two matching words, accepts run-together tags and prefers landscape', () => {
    const query = 'solar panels roof';
    const offTopic = photo('Car battery', ['battery']);
    const oneWord = photo('Roof tiles', ['roof']);
    const tagged = photo('IMG_2041', ['solarpanels', 'roof'], { width: 500, height: 700 });
    const wide = photo('Solar panel on a roof', ['house']);
    expect(relevance(query, tagged)).toBe(3);
    expect(pickImage(query, [offTopic, oneWord])).toBeNull();
    expect(pickImage(query, [offTopic, oneWord, tagged])).toBe(tagged);
    expect(pickImage(query, [tagged, wide])).toBe(wide); // same 3 words, landscape wins the tie
    expect(pickImage(query, [wide, photo('Solar roof panels', [], { width: 600, height: 800 })])).toBe(wide);
  });

  it('skips non-https and tiny pictures', () => {
    const query = 'apple tree';
    expect(pickImage(query, [photo('Apple tree', [], { url: 'http://img.example/a.jpg' })])).toBeNull();
    expect(pickImage(query, [photo('Apple tree', [], { url: 'javascript:alert(1)' })])).toBeNull();
    expect(pickImage(query, [photo('Apple tree', [], { width: 120 })])).toBeNull();
  });

  it('a one-word phrase needs one match', () => {
    expect(pickImage('volcano', [photo('Volcano at night')])?.title).toBe('Volcano at night');
  });
});

describe('creditLine', () => {
  it('names title, author, licence and the service', () => {
    expect(creditLine(photo('Solar Panel Roof'), 'Openverse')).toBe('"Solar Panel Roof" by Ana Pop, CC BY 2.0, via Openverse');
    expect(creditLine(photo('', [], { creator: '', license: 'CC0' }), 'Openverse')).toBe('Photo, CC0, via Openverse');
  });
});

describe('Illustrator', () => {
  it('waits for 3 bullets, then places one relevant picture with the model asked in JSON mode', async () => {
    const images = fakeImages([photo('Solar panels on a roof', ['solar', 'roof'])]);
    const { llm, placed, illustrator } = setup(['{"query":"solar panels roof"}'], images);
    await illustrator.consider(deckWith([{ title: 'Solar panels', bullets: ['a', 'b'] }]));
    expect(llm.requests).toHaveLength(0);

    await illustrator.consider(deckWith([SOLAR]));
    expect(llm.requests[0]?.jsonSchema).toBe(IMAGE_QUERY_SCHEMA);
    expect(llm.requests[0]?.user).toContain('"title":"Solar panels"');
    expect(images.queries).toEqual(['solar panels roof']);
    expect(placed).toEqual([
      {
        slideId: 's1',
        image: {
          url: 'https://img.example/Solar%20panels%20on%20a%20roof.jpg',
          alt: 'Solar panels on a roof',
          credit: '"Solar panels on a roof" by Ana Pop, CC BY 2.0, via Openverse',
          sourceUrl: 'https://img.example/page',
        },
      },
    ]);
  });

  it('a "no photo" answer or no relevant result means no picture, and the slide is not asked again', async () => {
    const images = fakeImages([photo('Car battery', ['battery'])]);
    const { llm, placed, illustrator } = setup(['{"query":""}', '{"query":"solar panels roof"}'], images);
    const deck = deckWith([{ title: 'Pythagoras', bullets: ['a² + b² = c²', 'hypotenuse', 'right angle'] }, SOLAR]);
    await illustrator.consider(deck);
    await illustrator.consider(deck);
    expect(llm.requests).toHaveLength(2); // one try per slide
    expect(images.queries).toEqual(['solar panels roof']);
    expect(placed).toHaveLength(0);
  });

  it('skips slides that already have a picture', async () => {
    const images = fakeImages([]);
    const { llm, illustrator } = setup([], images);
    const deck = deckWith([SOLAR]);
    const [first] = deck.slides;
    if (!first) throw new Error('no slide');
    const pictured: DeckState = { ...deck, slides: [{ ...first, image: { url: 'https://x/a.jpg', alt: '', credit: '', sourceUrl: 'https://x' } }] };
    await illustrator.consider(pictured);
    expect(llm.requests).toHaveLength(0);
  });

  it('after a network error it waits, then tries the same slide again', async () => {
    const images = fakeImages(new Error('offline'));
    const { clock, llm, illustrator } = setup(['{"query":"solar panels roof"}', '{"query":"solar panels roof"}'], images);
    const deck = deckWith([SOLAR]);
    await illustrator.consider(deck);
    clock.now = 10_000;
    await illustrator.consider(deck);
    expect(llm.requests).toHaveLength(1); // still waiting
    clock.now = 31_000;
    await illustrator.consider(deck);
    expect(llm.requests).toHaveLength(2);
  });

  it('close() drops a lookup in flight and stops further ones', async () => {
    let answer: (text: string) => void = () => undefined;
    const images = fakeImages([photo('Solar panels on a roof', ['solar', 'roof'])]);
    const placed: string[] = [];
    const illustrator = new Illustrator({
      llm: { name: 'slow', complete: () => new Promise<string>((resolve) => (answer = resolve)) },
      images,
      logger: silentLogger,
      clock: () => 0,
      onImage: (slideId) => placed.push(slideId),
    });
    const pending = illustrator.consider(deckWith([SOLAR]));
    illustrator.close();
    answer('{"query":"solar panels roof"}');
    await pending;
    expect(placed).toHaveLength(0);
  });
});
