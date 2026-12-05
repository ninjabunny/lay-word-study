export interface Token {
  text: string;
  lemma: string | null;
  translit: string | null;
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

export interface LexiconEntry {
  lemma: string;
  translit: string;
  def: string;
}

export interface LexiconData {
  defs: Record<string, LexiconEntry>; // keyed by Greek lemma e.g. "λόγος"
  kittel: Set<string>;                // Greek lemmas with Kittel/TDNT entries
  kittelDefs: Record<string, string>; // lemma → Kittel definition text
}
