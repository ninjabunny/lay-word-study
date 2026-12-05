#!/usr/bin/env tsx
/**
 * Extracts TDNT (Little Kittel) entries from the local PDF.
 * Entries are matched to our kittel-lemmas.json via transliteration.
 *
 * Requires: pdftotext (brew install poppler)
 * Output:   public/data/kittel-defs.json
 *
 * Usage: npm run extract-kittel
 */
import { execSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');

const PDF_PATH = join(ROOT, 'pdfcoffee.com_theological-dictionary-of-the-new-testament-pdf-free.pdf');
const RAW_DIR  = join(ROOT, 'raw');
const CACHE    = join(RAW_DIR, 'kittel-full.txt');
const OUTPUT   = join(ROOT, 'public', 'data', 'kittel-defs.json');
const LEMMAS   = join(ROOT, 'public', 'data', 'kittel-lemmas.json');
const BDAG     = join(ROOT, 'public', 'data', 'bdag-defs.json');

mkdirSync(RAW_DIR, { recursive: true });

// ── 1. Extract PDF text ───────────────────────────────────────────────────────

if (!existsSync(CACHE)) {
  console.log('Extracting PDF text…');
  execSync(`pdftotext "${PDF_PATH}" "${CACHE}"`);
} else {
  console.log('Cache hit:', CACHE);
}

const fullText = readFileSync(CACHE, 'utf-8');
console.log(`Text: ${(fullText.length / 1024).toFixed(0)} KB`);

// ── 2. Parse entries ──────────────────────────────────────────────────────────
//
// Entry headword line pattern (at column 0):
//   word [English meaning], word2 [meaning2], ...
// where "word" is a Latin-with-diacritics transliteration of a Greek word.
//
// Character range covers Latin Extended-A/B and Latin Extended Additional
// (the diacritic forms used in TDNT transliteration).

const TRANSLIT_CHAR = '[A-Za-zÀ-ɏḀ-ỿ]';
const TC = `${TRANSLIT_CHAR}[A-Za-zÀ-ɏḀ-ỿ'\\-]*`;
const WORD_GROUP = `${TC}(?:,\\s*${TC})*`;
// word [meaning]  –  normal entry with English gloss
const GLOSS_RE  = new RegExp(`^${WORD_GROUP} \\[`);
// word.           –  standalone headword, no gloss (e.g. "archiereús.")
const PERIOD_RE = new RegExp(`^${WORD_GROUP}\\.\\s*$`);
// word. Sentence  –  headword with content starting on same line (e.g. "apokalýptō, apokálypsis. These...")
const INLINE_RE = new RegExp(`^${WORD_GROUP}\\. [A-Z]`);

function isHeadwordLine(line: string): boolean {
  if (line.startsWith('cf.') || line.startsWith('i.e.') || line.startsWith('e.g.')) return false;
  if (/^\d/.test(line)) return false;           // skip numbered sub-sections (1. 2. etc.)
  if (/^[A-Za-z]\.(\s|$)/.test(line)) return false; // skip single-letter outline markers (A. B. a. b. etc.)
  return GLOSS_RE.test(line) || PERIOD_RE.test(line) || INLINE_RE.test(line);
}

// Extract all individual headwords from an entry header line.
// Pulls every `word [meaning]` token from the line.
function extractHeadwords(line: string): string[] {
  const re = new RegExp(`(${TRANSLIT_CHAR}[A-Za-zÀ-ɏḀ-ỿ'\\-]*)\\s*\\[`, 'g');
  const words: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const w = m[1].trim();
    if (w.length >= 2) words.push(w);
  }
  if (words.length === 0) {
    // Period or inline format: extract word tokens before the first '.'
    const beforeDot = line.split('.')[0];
    const wordRe = new RegExp(`${TRANSLIT_CHAR}[A-Za-zÀ-ɏḀ-ỿ'\\-]*`, 'g');
    let wm: RegExpExecArray | null;
    while ((wm = wordRe.exec(beforeDot)) !== null) {
      if (wm[0].length >= 2) words.push(wm[0]);
    }
  }
  return words;
}

interface KittelEntry { headLine: string; words: string[]; body: string }

const entries: KittelEntry[] = [];
const lines = fullText.split('\n');
let current: { headLine: string; words: string[]; rawLines: string[] } | null = null;

for (const line of lines) {
  if (isHeadwordLine(line)) {
    if (current) {
      const hasBody = current.rawLines.some(l => l.trim().length > 0);
      if (!hasBody) {
        // Consecutive headword lines — merge words into the same article block
        current.words.push(...extractHeadwords(line));
      } else {
        entries.push({
          headLine: current.headLine,
          words: current.words,
          body: current.rawLines.join(' ').replace(/\s+/g, ' ').trim(),
        });
        current = { headLine: line, words: extractHeadwords(line), rawLines: [] };
      }
    } else {
      current = { headLine: line, words: extractHeadwords(line), rawLines: [] };
    }
  } else if (current) {
    if (!/^\d+$/.test(line.trim())) {   // skip bare page numbers
      current.rawLines.push(line);
    }
  }
}
if (current) {
  entries.push({ headLine: current.headLine, words: current.words,
    body: current.rawLines.join(' ').replace(/\s+/g, ' ').trim() });
}

console.log(`Parsed ${entries.length} entries`);

// ── 3. Build normalised translit → entry map ──────────────────────────────────

function norm(s: string): string {
  return s.normalize('NFD')
    .replace(/[̀-ͯ]/g, '')        // strip all combining diacritics
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase()
    .replace(/y/g, 'u');           // υ (upsilon) can be transliterated as y or u
}

const normMap = new Map<string, KittelEntry>();
for (const entry of entries) {
  for (const word of entry.words) {
    const key = norm(word);
    const existing = normMap.get(key);
    if (!existing || entry.body.length > existing.body.length) {
      normMap.set(key, entry);
    }
  }
}

// ── 4. Build translit lookup for our Greek lemmas ─────────────────────────────
//
// bdag-defs.json (keyed by lemma) already has `translit` for every lemma
// that has a BDAG entry. Patch in the Kittel-only ones via a small table.

interface BdagEntry { lemma: string; translit: string; def: string }
const bdagDefs: Record<string, BdagEntry> = JSON.parse(readFileSync(BDAG, 'utf-8'));

// For lemmas not in BDAG, supply translit manually (from earlier migration patches)
const extraTranslit: Record<string, string> = {
  'ἀγάπη':      'agápē',       // not in BDAG
  'αἷμα':       'haíma',       // BDAG translit garbled; correct form is haíma
  'ἀγαπητός':   'agapētós',
  'αἰών':       'aiṓn',
  'ἀποκάλυψις': 'apokálypsis',
  'ἀπόστολος':  'apóstolos',
  'ἀρχιερεύς':  'archiereús',
  'βασιλεία':   'basileía',
  'γραφή':      'graphḗ',
  'δαιμόνιον':  'daimónion',
  'διάβολος':   'diábolos',
  'διακονία':   'diakonía',
  'δικαιοσύνη': 'dikaiosýnē',
  'δύναμις':    'dýnamis',
  'εἰρήνη':     'eirḗnē',
  'ἐκκλησία':   'ekklēsía',
  'ἐλπίς':      'elpís',
  'ἐντολή':     'entolḗ',
  'ἔργον':      'érgon',
  'εὐαγγέλιον': 'euangélion',
  'θεωρέω':     'theōréō',
  'ἱερόν':      'hierón',
  'καιρός':     'kairós',
  'καρδία':     'kardía',
  'κρίνω':      'krínō',
  'νεκρός':     'nekrós',
  'οἶκος':      'oîkos',
  'παιδεία':    'paideía',
  'παράκλητος': 'paráklētos',
  'πίστις':     'pístis',
  'ποιέω':      'poiéō',
  'προσεύχομαι':'proseúchomai',
  'ῥῆμα':       'rhēma',
  'σημεῖον':    'sēmeîon',
  'σοφία':      'sophía',
  'σταυρός':    'staurós',
  'σώζω':       'sṓzō',
  'χαρά':       'chará',
  'ψυχή':       'psychḗ',
};

function translitForLemma(lemma: string): string {
  return extraTranslit[lemma] ?? bdagDefs[lemma]?.translit ?? '';
}

// ── 5. Match lemmas → entries ─────────────────────────────────────────────────

function capText(body: string, maxChars = 3000): string {
  if (body.length <= maxChars) return body;
  // Try to break at a sentence boundary
  const cut = body.lastIndexOf('. ', maxChars);
  return cut > 200 ? body.slice(0, cut + 1) + ' …' : body.slice(0, maxChars) + '…';
}

const kittelLemmas: string[] = JSON.parse(readFileSync(LEMMAS, 'utf-8'));
const result: Record<string, string> = {};
const missing: string[] = [];

for (const lemma of kittelLemmas) {
  const translit = translitForLemma(lemma);
  if (!translit) { missing.push(`${lemma} (no translit)`); continue; }

  const entry = normMap.get(norm(translit));
  if (entry) {
    result[lemma] = capText(entry.body);
  } else {
    missing.push(`${lemma} (${translit} → ${norm(translit)})`);
  }
}

console.log(`\nMatched: ${Object.keys(result).length} / ${kittelLemmas.length}`);
if (missing.length) {
  console.log('Unmatched:');
  missing.forEach(m => console.log(' ', m));
}

writeFileSync(OUTPUT, JSON.stringify(result, null, 2), 'utf-8');
console.log(`\nWritten: ${OUTPUT}`);
