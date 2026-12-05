import './styles.css';
import type { Chapter, LexiconData, LexiconEntry } from './types';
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

// Chapters available in public/data/. Add a row here after `npm run fetch-chapter`.
const CHAPTERS: { slug: string; label: string }[] = [
  { slug: 'john-1', label: 'John 1' },
  ...Array.from({ length: 16 }, (_, i) => ({ slug: `romans-${i + 1}`, label: `Romans ${i + 1}` })),
];

function currentSlug(): string {
  const h = decodeURIComponent(location.hash.slice(1));
  return CHAPTERS.some(c => c.slug === h) ? h : CHAPTERS[0].slug;
}

// ── Highlight mode ────────────────────────────────────────────────────────────

type HighlightMode = 'off' | 'all' | 'varied';
const MODE_KEY = 'highlight-mode';
const MODES: { value: HighlightMode; label: string }[] = [
  { value: 'off', label: 'Highlights: off' },
  { value: 'all', label: 'Highlights: all words' },
  { value: 'varied', label: 'Highlights: hidden repetition' },
];

function loadMode(): HighlightMode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m === 'off' || m === 'all' || m === 'varied') return m;
  } catch { /* storage unavailable */ }
  return 'all';
}

function applyMode(mode: HighlightMode): void {
  document.body.dataset.highlight = mode;
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* storage unavailable */ }
}

function buildModeSelect(): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'nav-select nav-mode';
  select.setAttribute('aria-label', 'Highlight mode');
  select.title = 'Hidden repetition: one Greek word translated by different English words';
  const current = loadMode();
  for (const m of MODES) select.add(new Option(m.label, m.value, false, m.value === current));
  applyMode(current);
  select.addEventListener('change', () => applyMode(select.value as HighlightMode));
  return select;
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

  const select = document.createElement('select');
  select.className = 'nav-select';
  select.setAttribute('aria-label', 'Chapter');
  for (const c of CHAPTERS) select.add(new Option(c.label, c.slug, false, c.slug === slug));
  select.addEventListener('change', () => go(select.value));

  const next = document.createElement('button');
  next.className = 'nav-btn';
  next.textContent = '›';
  next.title = 'Next chapter';
  next.disabled = idx >= CHAPTERS.length - 1;
  next.addEventListener('click', () => go(CHAPTERS[idx + 1].slug));

  nav.append(prev, select, next, buildModeSelect());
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
    const [chapterRes, defsRes, kittelRes, kittelDefsRes] = await Promise.all([
      fetch(`./data/${slug}.json`),
      fetch('./data/bdag-defs.json'),
      fetch('./data/kittel-lemmas.json'),
      fetch('./data/kittel-defs.json'),
    ]);

    if (!chapterRes.ok) throw new Error(`chapter HTTP ${chapterRes.status}`);
    if (!defsRes.ok) throw new Error(`bdag-defs HTTP ${defsRes.status}`);
    if (!kittelRes.ok) throw new Error(`kittel-lemmas HTTP ${kittelRes.status}`);
    if (!kittelDefsRes.ok) throw new Error(`kittel-defs HTTP ${kittelDefsRes.status}`);

    const chapter = await chapterRes.json() as Chapter;
    const defs = await defsRes.json() as Record<string, LexiconEntry>;
    const kittelArr = await kittelRes.json() as string[];
    const kittelDefs = await kittelDefsRes.json() as Record<string, string>;

    const lex: LexiconData = {
      defs,
      kittel: new Set(kittelArr),
      kittelDefs,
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
