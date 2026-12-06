#!/usr/bin/env tsx
/**
 * Adds every content-word lemma in the chapter data to lexicon/kittel-lemmas.json
 * so extract-kittel can try to match it against TDNT headwords. Little Kittel only
 * has articles for theologically significant words, so a headword match is the filter;
 * lemmas with no match simply get no Kittel entry.
 *
 * Usage: npm run add-kittel-candidates   (then npm run extract-kittel)
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FUNCTION_WORDS } from '../src/functionwords.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const LEMMAS = join(ROOT, 'lexicon', 'kittel-lemmas.json');
const bdag = JSON.parse(readFileSync(join(ROOT, 'lexicon', 'bdag-defs.json'), 'utf-8'));
const existing: string[] = JSON.parse(readFileSync(LEMMAS, 'utf-8'));

// Pronouns, particles, prepositions: grammatical, never worth a TDNT lookup.
const GRAMMATICAL = new Set(['ὁ','αὐτός','ὅς','ἐγώ','σύ','οὗτος','ἐκεῖνος','τίς','τις','τὶς','καί','δέ',
  'γάρ','οὖν','ἀλλά','ὅτι','ἵνα','εἰ','μή','οὐ','ἐν','εἰς','ἐκ','διά','κατά','εἰμί','πᾶς','νῦν','ἰδού',
  'δύναμαι','ὡς','καθώς','ἐάν','ἄν','τε','μέν','πρός','ἐπί','ὑπό','ὑπέρ','περί','μετά','παρά','ἀπό','σύν']);

const cand = new Set<string>();
for (const f of readdirSync(DATA).filter(f => /-\d+\.json$/.test(f))) {
  const ch = JSON.parse(readFileSync(join(DATA, f), 'utf-8'));
  for (const v of ch.verses) for (const t of v.tokens) {
    if (!t.lemma || !bdag[t.lemma] || GRAMMATICAL.has(t.lemma)) continue;
    if (FUNCTION_WORDS.has(t.text.toLowerCase().replace(/[^a-z]/g, ''))) continue;
    cand.add(t.lemma);
  }
}
const add = [...cand].filter(l => !existing.includes(l));
writeFileSync(LEMMAS, JSON.stringify([...existing, ...add], null, 2));
console.log(`Added ${add.length} candidate lemmas (${existing.length + add.length} total)`);
