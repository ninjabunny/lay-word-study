/** Number of definition shard files under public/data/lex/. */
export const SHARD_COUNT = 256;

/** Stable lemma → shard name ("00".."ff"). Shared by the build script and the app. */
export function shardOf(lemma: string): string {
  let h = 0x811c9dc5; // FNV-1a over UTF-16 code units
  for (let i = 0; i < lemma.length; i++) {
    h ^= lemma.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % SHARD_COUNT).toString(16).padStart(2, '0');
}
