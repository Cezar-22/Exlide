import { describe, expect, it } from 'vitest';
import { MockLlmProvider } from '../src/adapters/llm/mock.ts';
import { silentLogger } from '../src/core/debug.ts';
import { emptyDeck, type DeckState, type SlideImage } from '../src/core/deck.ts';
import {
  creditLine,
  IMAGE_CHECK_SCHEMA,
  IMAGE_QUERY_SCHEMA,
  Illustrator,
  isSchoolSafe,
  parseFits,
  parseImageQuery,
  pickImage,
  relevance,
  searchPhrases,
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
  it('needs two matching words, one of them in the title; accepts run-together tags', () => {
    const query = 'solar panels roof';
    const offTopic = photo('Car battery', ['battery']);
    const oneWord = photo('Roof tiles', ['roof']);
    const tagsOnly = photo('IMG_2041', ['solarpanels', 'roof']);
    const tagged = photo('Rooftop in Cluj', ['solarpanels'], { width: 500, height: 700 });
    expect(relevance(query, tagsOnly)).toBe(3);
    expect(pickImage(query, [offTopic, oneWord, tagsOnly])).toBeNull();
    expect(pickImage(query, [offTopic, oneWord, tagsOnly, tagged])).toBe(tagged);
  });

  it('prefers more words in the title, then landscape', () => {
    const query = 'solar panels roof';
    const wide = photo('Solar panel on a roof', ['house']);
    const tall = photo('Solar roof panels', [], { width: 600, height: 800 });
    expect(pickImage(query, [photo('Rooftop in Cluj', ['solarpanels']), wide])).toBe(wide);
    expect(pickImage(query, [tall, wide])).toBe(wide);
  });

  it('vague searches and category-only matches get no picture', () => {
    expect(pickImage('objects in motion', [photo('Motion detector with LED spotlight', ['Objects'])])).toBeNull();
    expect(pickImage('right triangle sides', [photo('FS RQ dia', ['Right triangles'])])).toBeNull();
    expect(pickImage('right triangle sides', [photo('Right triangle', ['Triangles'])])?.title).toBe('Right triangle');
  });

  it('skips non-https and tiny pictures', () => {
    const query = 'apple tree';
    expect(pickImage(query, [photo('Apple tree', [], { url: 'http://img.example/a.jpg' })])).toBeNull();
    expect(pickImage(query, [photo('Apple tree', [], { url: 'javascript:alert(1)' })])).toBeNull();
    expect(pickImage(query, [photo('Apple tree', [], { width: 120 })])).toBeNull();
  });

  it('never repeats a picture that is already on another slide', () => {
    const first = photo('Home battery storage');
    const second = photo('Battery storage at home');
    expect(pickImage('home battery storage', [first, second], new Set([first.url]))).toBe(second);
  });

  it('a one-word phrase needs one match', () => {
    expect(pickImage('volcano', [photo('Volcano at night')])?.title).toBe('Volcano at night');
  });
});

describe('parseFits', () => {
  it('only a clear yes counts', () => {
    expect(parseFits('{"fits":true}')).toBe(true);
    expect(parseFits('{ "fits" : false }')).toBe(false);
    expect(parseFits('yes')).toBe(false);
  });
});

describe('searchPhrases', () => {
  it('drops filler and vague words, then tries the first two words', () => {
    expect(searchPhrases('rocket gas exhaust')).toEqual(['rocket gas exhaust', 'rocket gas']);
    expect(searchPhrases('binary search process')).toEqual(['binary search']);
    expect(searchPhrases('volcano')).toEqual(['volcano']);
    // Mostly vague: one clear word left, so no search at all.
    expect(searchPhrases('objects in motion')).toEqual([]);
    expect(searchPhrases('inverter function and types')).toEqual([]);
    expect(searchPhrases('the of')).toEqual([]);
  });
});

describe('school filter', () => {
  it('drops pictures whose title or tags are not for a classroom, whatever the service', () => {
    const query = 'beach summer';
    expect(isSchoolSafe(photo('Beach in summer', ['Sand']))).toBe(true);
    expect(isSchoolSafe(photo('Essex coast', ['Sussex beaches']))).toBe(true); // "sex" only at a word start
    expect(isSchoolSafe(photo('Beach in summer', ['Nude beaches']))).toBe(false);
    expect(pickImage(query, [photo('Naked beach summer'), photo('Summer beach, Nudity')])).toBeNull();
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
    const { llm, placed, illustrator } = setup(['{"query":"solar panels roof"}', '{"fits":true}'], images);
    await illustrator.consider(deckWith([{ title: 'Solar panels', bullets: ['a', 'b'] }]));
    expect(llm.requests).toHaveLength(0);

    await illustrator.consider(deckWith([SOLAR]));
    expect(llm.requests[0]?.jsonSchema).toBe(IMAGE_QUERY_SCHEMA);
    expect(llm.requests[0]?.user).toContain('"title":"Solar panels"');
    expect(llm.requests[1]?.jsonSchema).toBe(IMAGE_CHECK_SCHEMA);
    expect(llm.requests[1]?.user).toContain('PICTURE: "Solar panels on a roof"');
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
    expect(images.queries).toEqual(['solar panels roof', 'solar panels']); // full phrase, then the first two words
    expect(placed).toHaveLength(0);
  });

  it('the model can say no to the best result; then the next one is checked', async () => {
    const first = photo('Gas mask, rocket', ['rocket']);
    const second = photo('Rocket launch exhaust gas');
    const images = fakeImages([first, second]);
    const { llm, placed, illustrator } = setup(['{"query":"rocket gas"}', '{"fits":false}', '{"fits":true}'], images);
    await illustrator.consider(deckWith([SOLAR]));
    expect(llm.requests).toHaveLength(3);
    expect(placed.map((p) => p.image.alt)).toEqual(['Rocket launch exhaust gas']);
  });

  it('two noes mean no picture', async () => {
    const images = fakeImages([photo('Rocket gas one'), photo('Rocket gas two'), photo('Rocket gas three')]);
    const { llm, placed, illustrator } = setup(['{"query":"rocket gas"}', '{"fits":false}', 'garbled'], images);
    await illustrator.consider(deckWith([SOLAR]));
    expect(llm.requests).toHaveLength(3); // at most two checks per search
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
