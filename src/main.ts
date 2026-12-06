import './styles.css';
import type { Chapter, LexiconData, LexIndexEntry, FullEntry } from './types';
import { shardOf } from './shard';
import { renderChapter } from './render';
import { renderWordList } from './wordlist';
import { Minimap } from './minimap';
import { buildColorMap, findVariedLemmas } from './coloring';

function mountFontControls(): void {
  let rootPx = 16;
  const bar = document.createElement('div');
  bar.className = 'font-controls';
  [['−', -1], ['+', 1]].forEach(([label, delta]) => {
    const btn = document.createElement('button');
    btn.className = 'font-btn';
    btn.textContent = String(label);
    btn.addEventListener('click', () => {
      rootPx += delta as number;
      document.documentElement.style.fontSize = rootPx + 'px';
    });
    bar.appendChild(btn);
  });
  document.body.appendChild(bar);
}

// New Testament books in canonical order: [file slug, display name, chapter count].
// Chapter files live at public/data/<slug>-<n>.json (built by scripts/fetch-nt.sh).
const BOOKS: [string, string, number][] = [
  ['matthew', 'Matthew', 28], ['mark', 'Mark', 16], ['luke', 'Luke', 24], ['john', 'John', 21],
  ['acts', 'Acts', 28], ['romans', 'Romans', 16], ['1_corinthians', '1 Corinthians', 16],
  ['2_corinthians', '2 Corinthians', 13], ['galatians', 'Galatians', 6], ['ephesians', 'Ephesians', 6],
  ['philippians', 'Philippians', 4], ['colossians', 'Colossians', 4],
  ['1_thessalonians', '1 Thessalonians', 5], ['2_thessalonians', '2 Thessalonians', 3],
  ['1_timothy', '1 Timothy', 6], ['2_timothy', '2 Timothy', 4], ['titus', 'Titus', 3],
  ['philemon', 'Philemon', 1], ['hebrews', 'Hebrews', 13], ['james', 'James', 5],
  ['1_peter', '1 Peter', 5], ['2_peter', '2 Peter', 3], ['1_john', '1 John', 5],
  ['2_john', '2 John', 1], ['3_john', '3 John', 1], ['jude', 'Jude', 1], ['revelation', 'Revelation', 22],
];

const CHAPTERS: { slug: string; label: string; book: string; n: number }[] = BOOKS.flatMap(
  ([book, name, count]) => Array.from({ length: count }, (_, i) => ({
    slug: `${book}-${i + 1}`, label: `${name} ${i + 1}`, book, n: i + 1,
  })),
);
const DEFAULT_SLUG = 'john-1';

function currentSlug(): string {
  const h = decodeURIComponent(location.hash.slice(1));
  return CHAPTERS.some(c => c.slug === h) ? h : DEFAULT_SLUG;
}

// ── Highlight mode ────────────────────────────────────────────────────────────

type HighlightMode = 'off' | 'all' | 'varied' | 'imperative';
const MODE_KEY = 'highlight-mode';
const MODES: { value: HighlightMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'all', label: 'All words' },
  { value: 'varied', label: 'Hidden repetition' },
  { value: 'imperative', label: 'Imperatives' },
];

function loadMode(): HighlightMode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m === 'off' || m === 'all' || m === 'varied' || m === 'imperative') return m;
  } catch { /* storage unavailable */ }
  return 'all';
}

function applyMode(mode: HighlightMode): void {
  document.body.dataset.highlight = mode;
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* storage unavailable */ }
}

const MODE_HINTS: Record<HighlightMode, string> = {
  off: 'No highlighting',
  all: 'Every word with a lexicon entry, one color per Greek word',
  varied: 'Hidden repetition: one Greek word translated by different English words',
  imperative: 'Greek imperative-mood verbs (commands)',
};

function buildModeButton(): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'nav-select nav-mode';
  let current = loadMode();
  const show = () => {
    const label = MODES.find(m => m.value === current)!.label;
    btn.textContent = label;
    btn.title = `${MODE_HINTS[current]} (click to cycle)`;
    btn.setAttribute('aria-label', `Highlight mode: ${label}. Click for next mode.`);
    btn.dataset.mode = current;
  };
  applyMode(current);
  show();
  btn.addEventListener('click', () => {
    const i = MODES.findIndex(m => m.value === current);
    current = MODES[(i + 1) % MODES.length].value;
    applyMode(current);
    show();
  });
  return btn;
}

function mountChapterNav(slug: string): void {
  const idx = CHAPTERS.findIndex(c => c.slug === slug);
  const nav = document.createElement('nav');
  nav.className = 'chapter-nav';

  const go = (s: string) => { location.hash = s; };

  const prev = document.createElement('button');
  prev.className = 'nav-btn';
  prev.textContent = '‹';
  prev.title = 'Previous chapter';
  prev.disabled = idx <= 0;
  prev.addEventListener('click', () => go(CHAPTERS[idx - 1].slug));

  const cur = CHAPTERS[idx];

  const bookSelect = document.createElement('select');
  bookSelect.className = 'nav-select nav-book';
  bookSelect.setAttribute('aria-label', 'Book');
  for (const [b, name] of BOOKS) bookSelect.add(new Option(name, b, false, b === cur.book));
  bookSelect.addEventListener('change', () => go(`${bookSelect.value}-1`));

  const chapterSelect = document.createElement('select');
  chapterSelect.className = 'nav-select nav-chapter';
  chapterSelect.setAttribute('aria-label', 'Chapter');
  const count = BOOKS.find(([b]) => b === cur.book)![2];
  for (let n = 1; n <= count; n++) chapterSelect.add(new Option(String(n), String(n), false, n === cur.n));
  chapterSelect.addEventListener('change', () => go(`${cur.book}-${chapterSelect.value}`));

  const next = document.createElement('button');
  next.className = 'nav-btn';
  next.textContent = '›';
  next.title = 'Next chapter';
  next.disabled = idx >= CHAPTERS.length - 1;
  next.addEventListener('click', () => go(CHAPTERS[idx + 1].slug));

  nav.append(prev, bookSelect, chapterSelect, next, buildModeButton());
  document.body.appendChild(nav);
}

// Components register document-level listeners, so a full reload is the
// simplest clean way to switch chapters.
window.addEventListener('hashchange', () => location.reload());

async function main(): Promise<void> {
  mountFontControls();
  const slug = currentSlug();
  mountChapterNav(slug);
  document.title = `${CHAPTERS.find(c => c.slug === slug)!.label} · Word Study`;
  const app = document.getElementById('app')!;

  try {
    const [chapterRes, indexRes] = await Promise.all([
      fetch(`./data/${slug}.json`),
      fetch('./data/lex-index.json'),
    ]);
    if (!chapterRes.ok) throw new Error(`chapter HTTP ${chapterRes.status}`);
    if (!indexRes.ok) throw new Error(`lex-index HTTP ${indexRes.status}`);

    const chapter = await chapterRes.json() as Chapter;
    const index = await indexRes.json() as Record<string, LexIndexEntry>;

    const shardCache = new Map<string, Promise<Record<string, FullEntry>>>();
    const lex: LexiconData = {
      index,
      full: (lemma) => {
        const name = shardOf(lemma);
        let p = shardCache.get(name);
        if (!p) {
          p = fetch(`./data/lex/${name}.json`).then(r => {
            if (!r.ok) throw new Error(`lex shard HTTP ${r.status}`);
            return r.json();
          });
          p.catch(() => shardCache.delete(name)); // allow retry
          shardCache.set(name, p);
        }
        return p.then(s => s[lemma] ?? {});
      },
    };

    const wordListEl = document.createElement('div');
    wordListEl.className = 'word-list-panel';

    const chapterBody = document.createElement('div');
    chapterBody.className = 'chapter-body';

    const minimapEl = document.createElement('div');
    minimapEl.className = 'minimap-col';

    const resizer = document.createElement('div');
    resizer.className = 'panel-resizer';
    resizer.addEventListener('mousedown', (e) => {
      e.preventDefault();
      resizer.classList.add('dragging');
      const startX = e.clientX;
      const startWidth = wordListEl.offsetWidth;
      const onMove = (e: MouseEvent) => {
        const w = Math.max(160, Math.min(520, startWidth + e.clientX - startX));
        document.documentElement.style.setProperty('--word-list-width', w + 'px');
      };
      const onUp = () => {
        resizer.classList.remove('dragging');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    app.appendChild(wordListEl);
    app.appendChild(resizer);
    app.appendChild(chapterBody);
    app.appendChild(minimapEl);

    const minimap = new Minimap(minimapEl);

    const selectByLemma = renderWordList(chapter, wordListEl, lex, minimap);
    const colors = buildColorMap(chapter, lex);
    const varied = findVariedLemmas(chapter, lex);
    renderChapter(chapter, chapterBody, lex, selectByLemma, colors, varied);
    wordListEl.querySelectorAll<HTMLElement>('[data-wl-lemma]').forEach(li => {
      const c = colors.get(li.dataset.wlLemma!);
      if (c) li.style.setProperty('--lemma-bg', c);
      if (varied.has(li.dataset.wlLemma!)) li.dataset.varied = '';
    });
  } catch (err) {
    app.innerHTML = `<p class="error">Could not load data: ${err instanceof Error ? err.message : String(err)}</p>`;
  }
}

main();
