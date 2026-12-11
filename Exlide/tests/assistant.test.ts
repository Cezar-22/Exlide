import { describe, expect, it } from 'vitest';
import { MockLlmProvider } from '../src/adapters/llm/mock.ts';
import { Assistant, parseSlideReply, SLIDE_SCHEMA, type AssistantRoles } from '../src/core/assistant.ts';
import { silentLogger } from '../src/core/debug.ts';
import { emptyDeck } from '../src/core/deck.ts';
import { Director } from '../src/core/director.ts';
import { GroqBudgetError } from '../src/core/groq-budget.ts';
import { applyOperations, editSlide } from '../src/core/reducer.ts';
import { TranscriptBuffer } from '../src/core/transcript.ts';

const add = (title: string, bullets: string[]) => JSON.stringify({ operations: [{ op: 'add_slide', title, bullets }] });
const NO_CHANGE = '{"operations":[{"op":"no_change"}]}';
const ALL: AssistantRoles = { polish: true, steering: true, summary: true };

const MASS = ['Car mass 15,000 kg', 'It accelerates at 2 m/s²', 'So the force is large'];
const POLISHED = JSON.stringify({ title: 'Newton’s second law', bullets: ['Car mass: 1500 kg', 'Acceleration: 2 m/s²', 'F = m·a = 3000 N'] });

/** A lesson with a local director (scripted) and a Groq assistant (scripted). */
function setup(directorScript: string[], groqScript: Array<string | Error>, roles: AssistantRoles = ALL) {
  const clock = { now: 0 };
  const transcript = new TranscriptBuffer();
  const local = new MockLlmProvider(directorScript, NO_CHANGE);
  const groq = new MockLlmProvider(groqScript, '{}');
  const director = new Director({
    llm: local,
    steeringLlm: roles.steering ? groq : null,
    transcript,
    clock: () => clock.now,
    logger: silentLogger,
  });
  const assistant = new Assistant({
    llm: groq,
    transcript,
    clock: () => clock.now,
    logger: silentLogger,
    language: 'en',
    roles,
    editSlide: (id, expected, next) => director.editSlide(id, expected, next),
  });
  const pending: Array<Promise<void>> = [];
  director.onDeckChange((deck) => pending.push(assistant.consider(deck)));
  const say = (text: string) => transcript.add({ text, isFinal: true, at: clock.now });
  const settle = () => Promise.all(pending);
  return { clock, transcript, local, groq, director, assistant, say, settle };
}

describe('Assistant: polishing a slide the class has left', () => {
  it('sends the slide and what was said while it was shown, then fixes it off screen', async () => {
    const { clock, groq, director, say, settle } = setup([add('Force', MASS), add('Friction', ['Slows things down', 'Depends on surfaces'])], [POLISHED]);
    clock.now = 1000;
    say('A car of fifteen hundred kilograms accelerates at two metres per second squared.');
    await director.tick();
    clock.now = 20_000;
    say('Now friction.');
    await director.tick();
    await settle();

    expect(groq.requests).toHaveLength(1);
    expect(groq.requests[0]?.jsonSchema).toBe(SLIDE_SCHEMA);
    expect(groq.requests[0]?.user).toContain('"Car mass 15,000 kg"');
    expect(groq.requests[0]?.user).toContain('fifteen hundred kilograms');
    expect(groq.requests[0]?.system).toContain('may already be about the next topic');

    const [force] = director.deck.slides;
    expect(force?.bullets).toEqual(['Car mass: 1500 kg', 'Acceleration: 2 m/s²', 'F = m·a = 3000 N']);
    expect(director.deck.currentId).toBe('s2'); // the screen stays on the new slide
    expect(director.deck.changedAt).toBe(20_000); // and its dwell is not restarted
  });

  it('skips a slide that changed meanwhile, is back on screen, or got a bad reply', async () => {
    const expected = { title: 'Force', bullets: MASS };
    const next = { title: 'Force', bullets: ['Car mass: 1500 kg'] };
    const s = setup([add('Force', MASS), add('Friction', ['a', 'b'])], []);
    s.say('x');
    await s.director.tick();
    expect(s.director.editSlide('s1', expected, next)).toBe('slide is on screen');
    s.clock.now = 9000;
    s.say('y');
    await s.director.tick();
    expect(s.director.editSlide('s1', { ...expected, bullets: ['other'] }, next)).toBe('slide changed meanwhile');
    expect(s.director.editSlide('s1', expected, { title: 'Force', bullets: ['one two three four five six seven eight nine ten eleven twelve thirteen'] })).toContain('13 words');
    expect(s.director.editSlide('s1', expected, next)).toBeNull();
    s.director.close();
    expect(s.director.editSlide('s1', { title: 'Force', bullets: next.bullets }, next)).toBe('session ended');
  });

  it('never drops half of the bullets, and skips quietly when the budget says no', async () => {
    const tooShort = JSON.stringify({ title: 'Force', bullets: ['Car mass: 1500 kg'] });
    const a = setup([add('Force', MASS), add('Friction', ['a', 'b'])], [tooShort]);
    a.say('x');
    await a.director.tick();
    a.clock.now = 9000;
    a.say('y');
    await a.director.tick();
    await a.settle();
    expect(a.director.deck.slides[0]?.bullets).toEqual(MASS);

    const b = setup([add('Force', MASS), add('Friction', ['a', 'b'])], [new GroqBudgetError('minute')]);
    b.say('x');
    await b.director.tick();
    b.clock.now = 9000;
    b.say('y');
    await b.director.tick();
    await b.settle();
    expect(b.director.deck.slides[0]?.bullets).toEqual(MASS);
  });

  it('tries a polish held back by the minute budget again later, at most 3 times', async () => {
    const two = applyOperations(emptyDeck(0), [{ op: 'add_slide', title: 'Force', bullets: MASS }, { op: 'add_slide', title: 'Friction', bullets: ['a', 'b'] }], 0);
    const onForce = { ...two, currentId: 's1' };
    const onFriction = { ...two, currentId: 's2' };
    const run = (script: Array<string | Error>) => {
      const clock = { now: 0 };
      const groq = new MockLlmProvider(script, '{}');
      const edits: string[] = [];
      const assistant = new Assistant({
        llm: groq,
        transcript: new TranscriptBuffer(),
        clock: () => clock.now,
        logger: silentLogger,
        language: 'en',
        roles: ALL,
        editSlide: (id) => (edits.push(id), null),
      });
      const at = async (ms: number, deck: typeof two) => {
        clock.now = ms;
        await assistant.consider(deck);
      };
      return { groq, edits, at };
    };
    const minute = () => new GroqBudgetError('minute');

    const later = run([minute(), POLISHED]);
    await later.at(0, onForce);
    await later.at(10_000, onFriction); // leaves Force: held back by the budget
    await later.at(20_000, onFriction); // a deck change, but too soon
    expect(later.groq.requests).toHaveLength(1);
    await later.at(30_000, onFriction); // 20 s later: tried again and applied
    expect(later.groq.requests).toHaveLength(2);
    expect(later.edits).toEqual(['s1']);

    const gaveUp = run([minute(), minute(), minute(), POLISHED]);
    await gaveUp.at(0, onForce);
    for (const ms of [10_000, 30_000, 50_000, 70_000, 90_000]) await gaveUp.at(ms, onFriction);
    expect(gaveUp.groq.requests).toHaveLength(3);
    expect(gaveUp.edits).toEqual([]);
  });

  it('does nothing when polishing is switched off', async () => {
    const { groq, director, say, clock, settle } = setup([add('Force', MASS), add('Friction', ['a', 'b'])], [POLISHED], { polish: false, steering: true, summary: true });
    say('x');
    await director.tick();
    clock.now = 9000;
    say('y');
    await director.tick();
    await settle();
    expect(groq.requests).toHaveLength(0);
  });
});

describe('Assistant: typed notes and the summary', () => {
  it('typed notes go to Groq; the local model covers when Groq fails', async () => {
    const helped = setup([], [add('Exercise', ['A 2 kg cart', 'Pushed with 6 N', 'Find a'])]);
    helped.director.steer('add a slide with an exercise');
    await helped.director.tick();
    expect(helped.groq.requests).toHaveLength(1);
    expect(helped.local.requests).toHaveLength(0);
    expect(helped.director.deck.slides[0]?.title).toBe('Exercise');

    const covered = setup([add('Exercise', ['Find a'])], [new GroqBudgetError('day-requests')]);
    covered.director.steer('add a slide with an exercise');
    await covered.director.tick();
    expect(covered.local.requests).toHaveLength(1);
    expect(covered.director.deck.slides[0]?.title).toBe('Exercise');

    const plain = setup([add('Seen', ['a'])], []);
    plain.say('hello');
    await plain.director.tick();
    expect(plain.groq.requests).toHaveLength(0); // speech alone stays local
  });

  it('adds one closing summary slide after Stop', async () => {
    const summary = JSON.stringify({ title: 'Summary', bullets: ['F = m·a', 'Friction slows motion', 'Forces come in pairs'] });
    const { director, assistant, say, clock, groq } = setup([add('Force', MASS), add('Friction', ['a', 'b'])], [summary], { polish: false, steering: true, summary: true });
    say('x');
    await director.tick();
    clock.now = 9000;
    say('y');
    await director.tick();
    expect(director.addClosingSlide('Summary', ['a'])).toBe('session still running');
    director.close();
    assistant.close();
    groq.requests.length = 0;
    const content = await assistant.summary(director.deck);
    expect(groq.requests).toHaveLength(1);
    expect(content).toEqual({ title: 'Summary', bullets: ['F = m·a', 'Friction slows motion', 'Forces come in pairs'] });
    expect(director.addClosingSlide(content?.title ?? '', content?.bullets ?? [])).toBeNull();
    expect(director.deck.slides.at(-1)?.title).toBe('Summary');
    expect(director.deck.currentId).toBe(director.deck.slides.at(-1)?.id);
    expect(director.addClosingSlide('Summary 2', ['a'])).toBe('already added');
  });

  it('no summary for a one-slide lesson or with the role off', async () => {
    const { assistant, groq } = setup([], ['{}']);
    const one = applyOperations(emptyDeck(0), [{ op: 'add_slide', title: 'A', bullets: ['x'] }], 0);
    expect(await assistant.summary(one)).toBeNull();
    expect(groq.requests).toHaveLength(0);
  });
});

describe('helpers', () => {
  it('parseSlideReply reads title and bullets, rejects other shapes', () => {
    expect(parseSlideReply('{"title":" T ","bullets":[" a ","",  "b"]}')).toEqual({ title: 'T', bullets: ['a', 'b'] });
    expect(parseSlideReply('Here: {"title":"T","bullets":["a"]}')).toEqual({ title: 'T', bullets: ['a'] });
    expect(parseSlideReply('{"title":"T","bullets":[1]}')).toBeNull();
    expect(parseSlideReply('nope')).toBeNull();
  });

  it('editSlide replaces content without showing the slide, and keeps its picture', () => {
    const deck = applyOperations(emptyDeck(0), [{ op: 'add_slide', title: 'A', bullets: ['x'] }, { op: 'add_slide', title: 'B', bullets: ['y'] }], 5);
    const withPicture = { ...deck, slides: deck.slides.map((s) => (s.id === 's1' ? { ...s, image: { url: 'https://i/a.jpg', alt: '', credit: '', sourceUrl: 'https://i' } } : s)) };
    const edited = editSlide(withPicture, 's1', 'A2', ['x2']);
    expect(edited.slides[0]).toMatchObject({ title: 'A2', bullets: ['x2'], image: { url: 'https://i/a.jpg' } });
    expect(edited).toMatchObject({ currentId: 's2', changedAt: 5, version: withPicture.version + 1 });
    expect(editSlide(edited, 's1', 'A2', ['x2'])).toBe(edited);
  });

  it('textBetween keeps only what was said in a time range', () => {
    const t = new TranscriptBuffer();
    t.add({ text: 'before', isFinal: true, at: 0 });
    t.add({ text: 'during one', isFinal: true, at: 10 });
    t.add({ text: 'during two', isFinal: true, at: 20 });
    t.add({ text: 'after', isFinal: true, at: 30 });
    expect(t.textBetween(10, 20, 1000)).toBe('during one during two');
    expect(t.textBetween(10, 20, 10)).toBe('during two');
  });
});
