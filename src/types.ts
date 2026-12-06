export interface Token {
  text: string;
  lemma: string | null;
  translit: string | null;
  parse?: string; // verbs only, e.g. "Verb - Aorist Imperative Active - 2nd Person Plural"
}

export interface Verse {
  number: number;
  tokens: Token[];
}

export interface Chapter {
  reference: { book: string; chapter: number };
  translation: string;
  verses: Verse[];
}

/** One row of public/data/lex-index.json (keys kept short — the file covers the whole NT). */
export interface LexIndexEntry {
  t: string;  // transliteration
  g: string;  // short gloss (from BDAG sense 1)
  b?: 1;      // has a BDAG entry
  k?: 1;      // has a Kittel/TDNT entry
}

export interface FullEntry {
  bdag?: string;
  kittel?: string;
}

export interface LexiconData {
  index: Record<string, LexIndexEntry>;          // keyed by Greek lemma e.g. "λόγος"
  full: (lemma: string) => Promise<FullEntry>;   // full definitions, fetched lazily by shard
}
