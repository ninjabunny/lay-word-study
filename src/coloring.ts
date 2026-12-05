import type { Chapter, Token, LexiconData } from './types';
import { FUNCTION_WORDS } from './functionwords';

/** True when a token gets highlighted: its lemma has a BDAG/Kittel entry and it isn't a function word. */
export function isHighlighted(token: Token, lex: LexiconData): boolean {
  if (!token.lemma) return false;
  if (FUNCTION_WORDS.has(token.text.toLowerCase().replace(/[^a-z]/g, ''))) return false;
  return Boolean(lex.defs[token.lemma] || lex.kittel.has(token.lemma));
}

// Golden-angle hue steps keep consecutive lemmas far apart on the color wheel;
// cycling lightness/chroma adds a second dimension so ~100+ lemmas stay distinct.
// All tones are light (OKLCH L ≥ 0.84) so #1a1a1a text stays ≥ ~10:1 contrast,
// while still clearly tinted against the #fafaf7 page.
const TONES: [number, number][] = [
  [0.90, 0.075],
  [0.85, 0.095],
  [0.93, 0.060],
];

function colorFor(i: number): string {
  const hue = (i * 137.508) % 360;
  const [l, c] = TONES[Math.floor(i / 7) % TONES.length];
  return `oklch(${l} ${c} ${hue.toFixed(1)})`;
}

/** Lemma → background color, unique per lemma, assigned in order of first appearance. */
export function buildColorMap(chapter: Chapter, lex: LexiconData): Map<string, string> {
  const colorMap = new Map<string, string>();
  for (const verse of chapter.verses) {
    for (const token of verse.tokens) {
      if (isHighlighted(token, lex) && !colorMap.has(token.lemma!)) {
        colorMap.set(token.lemma!, colorFor(colorMap.size));
      }
    }
  }
  return colorMap;
}

// ── Hidden repetition: one Greek lemma, several genuinely different English words ──

// Pronouns, articles and particles vary in English for purely grammatical reasons.
const GRAMMATICAL_LEMMAS = new Set([
  'ὁ', 'αὐτός', 'ὅς', 'ἐγώ', 'σύ', 'οὗτος', 'ἐκεῖνος', 'τίς', 'τις',
  'καί', 'δέ', 'γάρ', 'οὖν', 'ἀλλά', 'ὅτι', 'ἵνα', 'εἰ', 'μή', 'οὐ',
  'ἐν', 'εἰς', 'ἐκ', 'διά', 'κατά', 'εἰμί', 'πᾶς', 'τὶς', 'νῦν', 'ἰδού', 'δύναμαι',
]);

const IRREGULAR: Record<string, string> = {
  said: 'say', says: 'say', saw: 'see', seen: 'see', came: 'come', went: 'go', gone: 'go',
  gave: 'give', given: 'give', made: 'make', knew: 'know', known: 'know', became: 'become',
  told: 'tell', took: 'take', taken: 'take', spoke: 'speak', spoken: 'speak', found: 'find',
  sent: 'send', heard: 'hear', began: 'begin', begun: 'begin', born: 'bear', bore: 'bear',
  wrote: 'write', written: 'write', stood: 'stand', brought: 'bring', thought: 'think',
  left: 'leave', kept: 'keep', felt: 'feel', held: 'hold', led: 'lead', set: 'set',
  children: 'child', men: 'man', women: 'woman', need: 'need', feed: 'feed',
};

function stem(word: string): string {
  let w = IRREGULAR[word] ?? word;
  if (!IRREGULAR[word]) {
    if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
    else if (w.length > 4 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 3 && w.endsWith('ed')) w = w.slice(0, -2);
    else if (w.length > 5 && w.endsWith('ful')) w = w.slice(0, -3);   // sinful → sin
    else if (w.length > 5 && w.endsWith('ous')) w = w.slice(0, -3);   // glorious → glori
    else if (w.length > 3 && w.endsWith('es')) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  }
  // Shared tail so every path lands on the same form:
  // stopped→stop, tell→tel, come/coming→com, testify/testified→testifi, die/died→di
  if (/([^aeiou])\1$/.test(w)) w = w.slice(0, -1);
  if (w.length > 2 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 2 && w.endsWith('y')) w = w.slice(0, -1) + 'i';
  return w;
}

/**
 * Lemmas rendered by ≥2 distinct English roots in this chapter. Consecutive
 * highlighted tokens with the same lemma form one rendering (e.g. "set minds").
 */
export function findVariedLemmas(chapter: Chapter, lex: LexiconData): Set<string> {
  // Varied = at least two renderings with no root in common. "wait" vs
  // "wait eagerly" is padding; "said" vs "asked" is a different English word.
  const varied = new Set<string>();
  for (const [lemma, renderings] of renderingRoots(chapter, lex)) {
    const sets = [...renderings].map(r => new Set(r.split(' ')));
    outer: for (let i = 0; i < sets.length; i++) {
      for (let j = i + 1; j < sets.length; j++) {
        if (![...sets[i]].some(x => sets[j].has(x))) { varied.add(lemma); break outer; }
      }
    }
  }
  return varied;
}

export function renderingRoots(chapter: Chapter, lex: LexiconData): Map<string, Set<string>> {
  const roots = new Map<string, Set<string>>();
  for (const verse of chapter.verses) {
    let prev: string | null = null;
    let words: string[] = [];
    const flush = () => {
      if (prev && words.length && !GRAMMATICAL_LEMMAS.has(prev)) {
        const set = roots.get(prev) ?? new Set<string>();
        set.add(words.join(' '));
        roots.set(prev, set);
      }
      words = [];
    };
    for (const t of verse.tokens) {
      // Group by lemma (so "works all things together" stays one rendering),
      // but only keep the content words.
      if (t.lemma !== prev) { flush(); prev = t.lemma; }
      if (isHighlighted(t, lex)) {
        const w = t.text.toLowerCase().replace(/[^a-z]/g, '');
        if (w) words.push(stem(w));
      }
    }
    flush();
  }
  return roots;
}
