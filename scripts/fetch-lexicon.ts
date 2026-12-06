#!/usr/bin/env tsx
/**
 * Downloads the openscriptures Strong's Greek dictionary (CC-BY-SA, public domain)
 * and saves a trimmed version for only the Strong's numbers in our chapter JSON files.
 *
 * Outputs: lexicon/strongs-defs.json
 *
 * Usage: npm run fetch-lexicon
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');
const RAW_DIR = join(ROOT, 'raw');
const DATA_DIR = join(ROOT, 'public', 'data');
mkdirSync(RAW_DIR, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });

const CACHE_PATH = join(RAW_DIR, 'strongs-greek-dictionary.js');
const OUTPUT_PATH = join(ROOT, 'lexicon', 'strongs-defs.json');

// ── Download ──────────────────────────────────────────────────────────────────

async function getDict(): Promise<string> {
  if (existsSync(CACHE_PATH)) {
    console.log(`Cache hit: ${CACHE_PATH}`);
    return readFileSync(CACHE_PATH, 'utf-8');
  }
  const url =
    'https://raw.githubusercontent.com/openscriptures/strongs/master/greek/strongs-greek-dictionary.js';
  console.log(`Fetching: ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  writeFileSync(CACHE_PATH, text, 'utf-8');
  return text;
}

// ── Parse ─────────────────────────────────────────────────────────────────────

interface StrongsEntry {
  lemma: string;
  translit: string;
  strongs_def: string;
  derivation?: string;
}

function parseDict(js: string): Record<string, StrongsEntry> {
  // The file starts with a comment block then has JSON-like structure.
  // Find the first { that starts the JSON object.
  const start = js.indexOf('{"G');
  if (start === -1) throw new Error('Could not find JSON start in dictionary file');
  // The JS ends with the object; trim trailing semicolons/whitespace.
  const end = js.lastIndexOf('}') + 1;
  const raw = JSON.parse(js.slice(start, end));
  return raw as Record<string, StrongsEntry>;
}

// ── Collect all Strong's numbers used in our chapter data files ───────────────

function collectStrongs(lemmaToStrongs: Map<string, string>): Set<string> {
  const used = new Set<string>();
  const dataDir = join(ROOT, 'public', 'data');
  for (const file of readdirSync(dataDir)) {
    if (!file.endsWith('.json') || file.startsWith('strongs') || file.startsWith('kittel')) continue;
    try {
      const ch = JSON.parse(readFileSync(join(dataDir, file), 'utf-8'));
      for (const verse of (ch.verses ?? [])) {
        for (const token of (verse.tokens ?? [])) {
          if (token.strongs) used.add(token.strongs as string);
          // Older chapter files carry only the Greek lemma — map it back.
          else if (token.lemma && lemmaToStrongs.has(token.lemma)) used.add(lemmaToStrongs.get(token.lemma)!);
        }
      }
    } catch { /* skip bad files */ }
  }
  return used;
}

// ── Main ──────────────────────────────────────────────────────────────────────

const js = await getDict();
console.log('Parsing dictionary…');
const full = parseDict(js);
console.log(`Total entries: ${Object.keys(full).length}`);

const lemmaToStrongs = new Map<string, string>();
for (const [num, e] of Object.entries(full)) {
  if (e.lemma && !lemmaToStrongs.has(e.lemma)) lemmaToStrongs.set(e.lemma, num);
}
const used = collectStrongs(lemmaToStrongs);
console.log(`Strong's numbers in chapter data: ${used.size}`);

// Build trimmed output with only the entries we actually use
const result: Record<string, StrongsEntry> = {};
for (const s of used) {
  if (full[s]) result[s] = full[s];
  else console.warn(`  Missing: ${s}`);
}

writeFileSync(OUTPUT_PATH, JSON.stringify(result, null, 2), 'utf-8');
console.log(`Written: ${OUTPUT_PATH} (${Object.keys(result).length} entries)`);
