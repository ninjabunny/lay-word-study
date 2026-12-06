#!/usr/bin/env tsx
/**
 * Builds one chapter's word-level JSON.
 *
 * Sources:
 *   - BibleHub Strong's Lexicon pages (/strongs/<book>/<ch>-<v>.htm)
 *     → word-level NASB (1995) text + Strong's number per word.
 *     Each BH word cell may cover multiple English words (e.g., "all things")
 *     or contain bracketed additions (e.g., "[the]", "{have}").
 *     We strip brackets, split on spaces, and assign the same Strong's to all
 *     sub-words in a cell.
 *   - bolls.life NASB API → NASB 2020 verse text stored as a reference field.
 *
 * Output: public/data/<book>-<chapter>.json
 *
 * Usage: npm run fetch-chapter -- john 1
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'cheerio';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');

const [, , rawBook = 'john', rawChapter = '1'] = process.argv;
const book = rawBook.toLowerCase();
const chapterNum = parseInt(rawChapter, 10);
const slug = `${book}-${chapterNum}`;

const RAW_DIR = join(ROOT, 'raw');
const DATA_DIR = join(ROOT, 'public', 'data');
mkdirSync(RAW_DIR, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });
const OUTPUT_PATH = join(DATA_DIR, `${slug}.json`);

const DELAY_MS = 1200;

const BH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: 'https://biblehub.com/',
};

// ── Types ─────────────────────────────────────────────────────────────────────

interface Token {
  text: string;        // NASB display word
  strongs: string | null;
  lemma: string | null;  // Greek lemma (from Strong's dictionary) — what the app keys on
  translit: string | null;
  parse?: string;        // verbs only, e.g. "Verb - Aorist Imperative Active - 2nd Person Plural"
}

// Strong's number → Greek lemma, from the openscriptures dictionary
// (downloaded by `npm run fetch-lexicon` into raw/).
const STRONGS_DICT_PATH = join(RAW_DIR, 'strongs-greek-dictionary.js');
if (!existsSync(STRONGS_DICT_PATH)) {
  throw new Error(`Missing ${STRONGS_DICT_PATH} — run \`npm run fetch-lexicon\` first.`);
}
const strongsDictJs = readFileSync(STRONGS_DICT_PATH, 'utf-8');
const strongsDict = JSON.parse(
  strongsDictJs.slice(strongsDictJs.indexOf('{"G'), strongsDictJs.lastIndexOf('}') + 1),
) as Record<string, { lemma?: string }>;
const lemmaFor = (strongs: string | null): string | null =>
  (strongs && strongsDict[strongs]?.lemma) || null;

interface Verse {
  number: number;
  tokens: Token[];
  text: string;        // NASB 2020 from bolls.life (reference)
}

interface Chapter {
  reference: { book: string; chapter: number };
  translation: string;
  verses: Verse[];
}

// ── bolls.life ────────────────────────────────────────────────────────────────

const BOOK_NUMBERS: Record<string, number> = {
  matthew: 40, mark: 41, luke: 42, john: 43, acts: 44,
  romans: 45, '1corinthians': 46, '2corinthians': 47,
  galatians: 48, ephesians: 49, philippians: 50, colossians: 51,
  '1thessalonians': 52, '2thessalonians': 53, '1timothy': 54, '2timothy': 55,
  titus: 56, philemon: 57, hebrews: 58, james: 59,
  '1peter': 60, '2peter': 61, '1john': 62, '2john': 63, '3john': 64,
  jude: 65, revelation: 66,
  genesis: 1, exodus: 2, leviticus: 3, numbers: 4, deuteronomy: 5,
  joshua: 6, judges: 7, ruth: 8,
};

async function fetchBolls(): Promise<Record<number, string>> {
  const cacheFile = join(RAW_DIR, `bolls-NASB-${slug}.json`);
  if (existsSync(cacheFile)) {
    const data = JSON.parse(readFileSync(cacheFile, 'utf-8')) as { verse: number; text: string }[];
    return Object.fromEntries(data.map(v => [v.verse, v.text]));
  }
  const bookNum = BOOK_NUMBERS[book.replace(/_/g, '')];
  if (!bookNum) {
    console.warn(`Book "${book}" not in BOOK_NUMBERS — bolls.life text will be empty.`);
    return {};
  }
  const url = `https://bolls.life/get-text/NASB/${bookNum}/${chapterNum}/`;
  console.log(`bolls.life: ${url}`);
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) { console.warn(`bolls.life HTTP ${res.status}`); return {}; }
  const data = await res.json() as { verse: number; text: string }[];
  writeFileSync(cacheFile, JSON.stringify(data, null, 2), 'utf-8');
  return Object.fromEntries(data.map(v => [v.verse, v.text]));
}

// ── BibleHub strongs ──────────────────────────────────────────────────────────

async function fetchBHVerse(v: number): Promise<string | null> {
  const cacheFile = join(RAW_DIR, `nasb-strongs-${slug}-${v}.html`);
  if (existsSync(cacheFile)) return readFileSync(cacheFile, 'utf-8');

  // CACHE_ONLY=1 rebuilds from raw/ without network: a missing page counts as "no such verse".
  if (process.env.CACHE_ONLY) return null;
  const url = `https://biblehub.com/strongs/${book}/${chapterNum}-${v}.htm`;
  await new Promise(r => setTimeout(r, DELAY_MS));
  const res = await fetch(url, { headers: BH_HEADERS });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`BibleHub HTTP ${res.status}: ${url}`);
  const html = await res.text();
  writeFileSync(cacheFile, html, 'utf-8');
  return html;
}

/**
 * Strip italics markers used by BibleHub for NASB:
 *   [the]   → "the"    (square brackets mark implied Greek articles)
 *   {have}  → "have"   (curly braces mark added English words)
 */
function cleanBHWord(raw: string): string {
  return raw.replace(/\{([^}]*)\}/g, '$1').replace(/\[([^\]]*)\]/g, '$1').trim();
}

/**
 * Parse the Strong's Lexicon verse page from BibleHub.
 * Returns an array of tokens: one per individual English display word,
 * with the same Strong's number for all words that map to one Greek word.
 */
/**
 * Walk the DOM group-by-group rather than using flat parallel arrays.
 * Each BibleHub group looks like: word? → grk → translit → parse → str → str2
 * Some Greek words have no English counterpart (omitted in translation) — those
 * groups have no .word span and must be skipped to keep alignment correct.
 */
function parseBHVerse(html: string): Token[] {
  const $ = load(html);
  const leftbox = $('div#leftbox .padleft');
  if (!leftbox.length) return [];

  const tokens: Token[] = [];
  let pendingWord: string | null = null;
  let pendingTranslit: string | null = null;
  let pendingParse: string | null = null;

  leftbox.children().each((_i, el) => {
    const cls = ($(el).attr('class') ?? '').trim();

    if (cls === 'word') {
      pendingWord = $(el).text().trim();
      pendingTranslit = null;
      pendingParse = null;
    } else if (cls === 'translit') {
      const title = $(el).find('a').attr('title') ?? '';
      const tm = title.match(/^([^:]+):/);
      if (tm) pendingTranslit = tm[1].trim();
    } else if (cls === 'parse') {
      const p = $(el).text().trim();
      pendingParse = p.startsWith('Verb') ? p : null;
    } else if (cls === 'str') {
      // Strong's number
      const href = $(el).find('a[href]').attr('href') ?? '';
      const sm = href.match(/\/(greek|hebrew)\/(\d+)/);
      const strongs = sm ? (sm[1] === 'greek' ? 'G' : 'H') + sm[2] : null;

      if (pendingWord) {
        const cleaned = cleanBHWord(pendingWord);
        const parts = cleaned.split(/\s+/).filter(Boolean);
        for (let k = 0; k < parts.length; k++) {
          const tok: Token = { text: parts[k], strongs, lemma: lemmaFor(strongs), translit: k === 0 ? pendingTranslit : null };
          if (pendingParse) tok.parse = pendingParse; // on every sub-word, so "make disciples" is all one verb
          tokens.push(tok);
        }
        pendingWord = null;
        pendingTranslit = null;
        pendingParse = null;
      }
      // No pendingWord → Greek word omitted in English translation, skip
    }
  });

  return tokens;
}

// ── Main ──────────────────────────────────────────────────────────────────────

// "1_corinthians" → "1 Corinthians"
function capitalize(s: string): string {
  return s.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// Fetch bolls.life NASB 2020 verse texts (stored as reference)
const bollsText = await fetchBolls();

// Fetch BibleHub strongs per verse
console.log(`BibleHub: fetching strongs pages…`);
const verses: Verse[] = [];
let consecutive404 = 0;

for (let v = 1; v <= 300; v++) {
  const html = await fetchBHVerse(v);

  if (!html) {
    consecutive404++;
    if (consecutive404 >= 3) break;
    continue;
  }
  consecutive404 = 0;

  const tokens = parseBHVerse(html);
  if (tokens.length === 0) {
    console.warn(`  v${v}: 0 tokens`);
    continue;
  }

  verses.push({
    number: v,
    tokens,
    text: bollsText[v] ?? '',
  });

  process.stdout.write(`  v${v}(${tokens.length}) `);
  if (v % 10 === 0) process.stdout.write('\n');
}

process.stdout.write('\n');
console.log(`\nBuilt ${verses.length} verses.`);

// Stats
const total  = verses.reduce((a, v) => a + v.tokens.length, 0);
const tagged = verses.reduce((a, v) => a + v.tokens.filter(t => t.strongs).length, 0);
console.log(`Tagging: ${tagged}/${total} tokens (${Math.round(tagged / total * 100)}%)`);

console.log('\nVerse 1 sample:');
for (const t of verses[0]?.tokens.slice(0, 8) ?? []) {
  console.log(`  "${t.text}" → ${t.strongs ?? 'none'} (${t.translit ?? '-'})`);
}

const chapter: Chapter = {
  reference: { book: capitalize(book), chapter: chapterNum },
  translation: 'NASB',
  verses,
};

writeFileSync(OUTPUT_PATH, JSON.stringify(chapter, null, 2), 'utf-8');
console.log(`\nWritten: ${OUTPUT_PATH}`);
