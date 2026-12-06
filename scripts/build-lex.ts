#!/usr/bin/env tsx
/**
 * Splits the master lexicon files (lexicon/) into what the app loads:
 *   public/data/lex-index.json   lemma → { t: translit, g: short gloss, b?: has BDAG, k?: has Kittel }
 *                                (loaded once; drives highlighting and the word list)
 *   public/data/lex/<xx>.json    lemma → { bdag?, kittel? } full text, fetched on click
 *
 * Usage: npm run build-lex   (re-run after extract-bdag / extract-kittel)
 */
import { readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shardOf } from '../src/shard.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEX = join(ROOT, 'lexicon');
const OUT = join(ROOT, 'public', 'data');

const bdag = JSON.parse(readFileSync(join(LEX, 'bdag-defs.json'), 'utf-8')) as
  Record<string, { lemma: string; translit: string; def: string }>;
const kittel = JSON.parse(readFileSync(join(LEX, 'kittel-defs.json'), 'utf-8')) as Record<string, string>;
const strongs = JSON.parse(readFileSync(join(LEX, 'strongs-defs.json'), 'utf-8')) as
  Record<string, { lemma?: string; translit?: string }>;
const strongsTranslit = new Map(Object.values(strongs).filter(e => e.lemma).map(e => [e.lemma!, e.translit ?? '']));

function extractGloss(def: string): string {
  const m = def.match(/\b1\s+(.{4,})/);
  if (!m) return def.slice(0, 55).trim();
  return m[1].replace(/\(.*$/, '').slice(0, 55).trim().replace(/[,.]$/, '');
}

type IndexEntry = { t: string; g: string; b?: 1; k?: 1 };
const index: Record<string, IndexEntry> = {};
const shards: Record<string, Record<string, { bdag?: string; kittel?: string }>> = {};

for (const lemma of new Set([...Object.keys(bdag), ...Object.keys(kittel)])) {
  const b = bdag[lemma];
  const k = kittel[lemma];
  const e: IndexEntry = { t: b?.translit ?? strongsTranslit.get(lemma) ?? '', g: b ? extractGloss(b.def) : '' };
  if (b) e.b = 1;
  if (k) e.k = 1;
  index[lemma] = e;
  const s = (shards[shardOf(lemma)] ??= {});
  s[lemma] = { ...(b && { bdag: b.def }), ...(k && { kittel: k }) };
}

writeFileSync(join(OUT, 'lex-index.json'), JSON.stringify(index));
rmSync(join(OUT, 'lex'), { recursive: true, force: true });
mkdirSync(join(OUT, 'lex'), { recursive: true });
for (const [name, data] of Object.entries(shards)) {
  writeFileSync(join(OUT, 'lex', `${name}.json`), JSON.stringify(data));
}
console.log(`Index: ${Object.keys(index).length} lemmas; ${Object.keys(shards).length} shards`);
