#!/usr/bin/env tsx
/**
 * Extracts BDAG entries from the local PDF and saves definitions for every
 * Strong's number present in our chapter data.
 *
 * Requires: pdftotext (brew install poppler)
 * Output:   public/data/bdag-defs.json
 *
 * Usage: npm run extract-bdag
 */
import { execSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');

const PDF_PATH = join(ROOT, 'A Greek-English Lexicon of the - Bauer, Walter & Danker, Freder_10226.pdf');
const RAW_DIR = join(ROOT, 'raw');
const TEXT_CACHE = join(RAW_DIR, 'bdag-full.txt');
const STRONGS_PATH = join(ROOT, 'public', 'data', 'strongs-defs.json');
const OUTPUT_PATH = join(ROOT, 'public', 'data', 'bdag-defs.json');

mkdirSync(RAW_DIR, { recursive: true });

// ── Extract PDF text ──────────────────────────────────────────────────────────

if (!existsSync(TEXT_CACHE)) {
  console.log('Extracting PDF text (this may take ~30 s)…');
  execSync(`pdftotext "${PDF_PATH}" "${TEXT_CACHE}"`);
  console.log('Done.');
} else {
  console.log(`Cache hit: ${TEXT_CACHE}`);
}

const fullText = readFileSync(TEXT_CACHE, 'utf-8');
console.log(`Full text: ${(fullText.length / 1024).toFixed(0)} KB`);

// ── Parse entries ─────────────────────────────────────────────────────────────
//
// BDAG entry format (from pdftotext):
//   <headword>, <grammar> ⟦<translit>⟧ <definition>...—DELG. M-M. TW.
//
// We split on ⟦ (U+27E6) to isolate entries.

const OPEN  = '⟦'; // ⟦
const CLOSE = '⟧'; // ⟧

const chunks = fullText.split(OPEN);
console.log(`Split into ${chunks.length} chunks on ⟦`);

// headword (as written in BDAG) → { translit, def }
const bdagMap = new Map<string, { translit: string; def: string }>();

for (let i = 1; i < chunks.length; i++) {
  const chunk = chunks[i];
  const closeIdx = chunk.indexOf(CLOSE);
  if (closeIdx === -1) continue;

  const translit = chunk.slice(0, closeIdx).trim();
  const afterTranslit = chunk.slice(closeIdx + 1);

  // Definition: clean up newlines, keep up to ~2000 chars (enough to reach numbered senses
  // in long entries like θεός where grammar notes run ~700 chars before sense 1).
  let def = afterTranslit.replace(/\f/g, ' ').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  // Strip trailing bibliographic codes like "—DELG. M-M. TW." from the tail
  def = def.replace(/—(DELG|M-M|TW|Spicq|B-D-F|BDAG)[\w\s.,;–—-]*$/, '').trim();
  if (def.length > 2000) {
    // Try to end cleanly after the second sense or at 2000 chars
    const cut = def.indexOf('. 2 ', 800);
    def = cut > 0 ? def.slice(0, cut + 1) : def.slice(0, 2000) + '…';
  }

  // Headword: last non-empty line in the previous chunk, first Greek token.
  const prevChunk = chunks[i - 1];
  const prevLines = prevChunk.split('\n').map(l => l.trim()).filter(Boolean);
  const lastLine = prevLines[prevLines.length - 1] ?? '';

  // Extract the first "word" made of Greek Unicode characters
  const hw = lastLine.match(/^([Ͱ-Ͽἀ-῿̀-ͯΆ-ώ]+)/u);
  if (!hw || hw[1].length < 2) continue;

  const headword = hw[1];
  if (!bdagMap.has(headword)) {
    bdagMap.set(headword, { translit, def });
  }
}

console.log(`Parsed ${bdagMap.size} unique headwords`);

// ── Match Strong's → BDAG ─────────────────────────────────────────────────────

interface StrongsEntry { lemma: string; translit: string; strongs_def: string }
const strongsDefs = JSON.parse(readFileSync(STRONGS_PATH, 'utf-8')) as Record<string, StrongsEntry>;

// Normalise Greek (strip accents/breathings) for fuzzy matching
function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Build a secondary map: stripped headword → original headword (for fallback)
const strippedMap = new Map<string, string>();
for (const hw of bdagMap.keys()) {
  const stripped = stripDiacritics(hw);
  if (!strippedMap.has(stripped)) strippedMap.set(stripped, hw);
}

interface BdagDefEntry { lemma: string; translit: string; def: string }
// Keyed by Greek lemma (what the app looks up). Merge into the existing file so
// hand-patched entries from earlier runs are preserved.
const result: Record<string, BdagDefEntry> = existsSync(OUTPUT_PATH)
  ? JSON.parse(readFileSync(OUTPUT_PATH, 'utf-8'))
  : {};
let matched = 0;
const missing: string[] = [];

for (const [strongs, entry] of Object.entries(strongsDefs)) {
  if (!strongs.startsWith('G')) continue;
  const lemma = entry.lemma?.trim();
  if (!lemma) continue;
  if (result[lemma]) { matched++; continue; } // keep existing entry

  // 1. Exact match
  let bdagEntry = bdagMap.get(lemma);
  // 2. Stripped match (ignores accent differences)
  if (!bdagEntry) {
    const fallbackHw = strippedMap.get(stripDiacritics(lemma));
    if (fallbackHw) bdagEntry = bdagMap.get(fallbackHw);
  }

  if (bdagEntry) {
    result[lemma] = { lemma, translit: bdagEntry.translit, def: bdagEntry.def };
    matched++;
  } else {
    missing.push(`${strongs} (${lemma})`);
  }
}

console.log(`\nMatched: ${matched} / ${Object.keys(strongsDefs).length}`);
if (missing.length) console.log(`Unmatched:\n  ${missing.join('\n  ')}`);

writeFileSync(OUTPUT_PATH, JSON.stringify(result, null, 2), 'utf-8');
console.log(`\nWritten: ${OUTPUT_PATH} (${Object.keys(result).length} entries)`);
