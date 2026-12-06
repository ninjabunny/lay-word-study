import type { Chapter, LexiconData } from './types';
import type { Minimap } from './minimap';
import { FUNCTION_WORDS } from './functionwords';

function formatDef(raw: string): string {
  let s = raw.trim();

  const sense1 = s.search(/\b1 [a-zA-Z]/);
  if (sense1 > 0) s = s.slice(sense1);

  s = s
    .replace(/^\([^()[\]]*(?:\[[^\]]*\][^()[\]]*)*\)\s*\.?\s*/, '')
    .replace(/^prim\.\s+/, '');

  if (s.length > 900) {
    const cut = s.indexOf('. 2 ', 300);
    s = cut > 0 ? s.slice(0, cut + 1) + ' …' : s.slice(0, 900) + '…';
  }

  s = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  s = s.replace(/([.)]) ([1-9]) ([a-z])/g, '$1<br><b class="lex-sense">$2</b> $3');
  s = s.replace(/^([1-9]) ([a-z])/, '<b class="lex-sense">$1</b> $2');

  s = s.replace(/\(([^()]{2,120})\)/g, '<span class="lex-cite">($1)</span>');

  return s;
}

function dominantEnglish(lemma: string, chapter: Chapter): string {
  const freq = new Map<string, number>();
  for (const verse of chapter.verses) {
    for (const token of verse.tokens) {
      if (token.lemma !== lemma) continue;
      const clean = token.text.replace(/[^a-zA-Z]/g, '');
      if (!clean || FUNCTION_WORDS.has(clean.toLowerCase())) continue;
      freq.set(clean, (freq.get(clean) ?? 0) + 1);
    }
  }
  if (!freq.size) return '';
  return [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export function renderWordList(
  chapter: Chapter,
  container: HTMLElement,
  lex: LexiconData,
  minimap: Minimap,
  signal?: AbortSignal,
): (lemma: string) => void {
  const counts     = new Map<string, number>();
  const hasContent = new Map<string, boolean>();

  const totalTokens = chapter.verses.reduce((s, v) => s + v.tokens.length, 0);
  const positionMap = new Map<string, number[]>();
  let idx = 0;

  for (const verse of chapter.verses) {
    for (const token of verse.tokens) {
      if (token.lemma) {
        counts.set(token.lemma, (counts.get(token.lemma) ?? 0) + 1);

        const norm = idx / (totalTokens - 1);
        const arr = positionMap.get(token.lemma) ?? [];
        arr.push(norm);
        positionMap.set(token.lemma, arr);

        if (!FUNCTION_WORDS.has(token.text.toLowerCase().replace(/[^a-z]/g, ''))) {
          hasContent.set(token.lemma, true);
        }
      }
      idx++;
    }
  }

  const entries: {
    lemma: string; english: string; translit: string;
    gloss: string; count: number; inKittel: boolean;
  }[] = [];

  for (const [lemma, count] of counts) {
    const def = lex.index[lemma];
    if (!def?.b) continue;
    if (!hasContent.get(lemma)) continue;
    entries.push({
      lemma,
      english: dominantEnglish(lemma, chapter),
      translit: def.t,
      gloss: def.g,
      count,
      inKittel: Boolean(def.k),
    });
  }

  entries.sort((a, b) => b.count - a.count);

  // ── Bottom sheet (mobile) ────────────────────────────────────────────────
  const bottomSheet = document.createElement('div');
  bottomSheet.className = 'bottom-sheet';
  const bsBackdrop = document.createElement('div');
  bsBackdrop.className = 'bs-backdrop';
  const bsPanel = document.createElement('div');
  bsPanel.className = 'bs-panel';
  const bsClose = document.createElement('button');
  bsClose.className = 'bs-close';
  bsClose.type = 'button';
  bsClose.textContent = '×';
  bsClose.setAttribute('aria-label', 'Close definition');
  bsClose.addEventListener('click', (e) => { e.stopPropagation(); clearSelection(); });
  const bsContent = document.createElement('div');
  bsContent.className = 'bs-content';
  bsPanel.appendChild(bsClose);
  bsPanel.appendChild(bsContent);
  bottomSheet.appendChild(bsBackdrop);
  bottomSheet.appendChild(bsPanel);
  document.body.appendChild(bottomSheet);
  signal?.addEventListener('abort', () => bottomSheet.remove());

  bsBackdrop.addEventListener('click', () => clearSelection());

  // ── Definition panel (desktop) ───────────────────────────────────────────
  const detailPanel = document.createElement('div');
  detailPanel.className = 'lex-detail';
  detailPanel.hidden = true;
  container.appendChild(detailPanel);

  // ── Horizontal resizer between definition and word list ──────────────────
  const hResizer = document.createElement('div');
  hResizer.className = 'h-resizer';
  hResizer.hidden = true;
  container.appendChild(hResizer);

  hResizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    hResizer.classList.add('dragging');
    const startY = e.clientY;
    const startH = detailPanel.offsetHeight;
    const onMove = (e: MouseEvent) => {
      const h = Math.max(60, startH + e.clientY - startY);
      detailPanel.style.height = h + 'px';
    };
    const onUp = () => {
      hResizer.classList.remove('dragging');
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // ── Word list ────────────────────────────────────────────────────────────
  const listWrap = document.createElement('div');
  listWrap.className = 'wl-scroll';
  container.appendChild(listWrap);

  const heading = document.createElement('p');
  heading.className = 'wl-heading';
  heading.textContent = `${entries.length} lexical words`;
  listWrap.appendChild(heading);

  const list = document.createElement('ul');
  list.className = 'wl-list';
  listWrap.appendChild(list);

  let selectedLemma: string | null = null;

  function clearSelection(): void {
    if (!selectedLemma) return;
    document.querySelectorAll<HTMLElement>(`[data-lemma="${selectedLemma}"]`)
      .forEach(el => el.classList.remove('lemma-active'));
    minimap.clear();
    selectedLemma = null;
    detailPanel.hidden = true;
    hResizer.hidden = true;
    bottomSheet.classList.remove('bs-open');
    list.querySelectorAll<HTMLElement>('.wl-item--selected')
      .forEach(el => el.classList.remove('wl-item--selected'));
  }

  function buildDefHtml(
    lemma: string, english: string, translit: string, inKittel: boolean,
    full: { bdag?: string; kittel?: string } | null,
  ): string {
    const defHtml = !full ? '<em>loading…</em>'
      : full.bdag ? formatDef(full.bdag) : '<em>no definition available</em>';
    const kittelText = full?.kittel;
    const kittelHtml = kittelText
      ? kittelText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      : '';
    return `
      <div class="lex-header">
        <span class="lex-english">${english || lemma}</span>
        <span class="lex-lemma-small">${lemma}</span>
        <span class="lex-translit">${translit}</span>
      </div>
      <div class="lex-badges">
        ${inKittel ? '<span class="badge badge-kittel">Kittel</span>' : ''}
        <span class="badge badge-bdag">BDAG</span>
      </div>
      <p class="lex-def">${defHtml}</p>
      ${kittelHtml ? `<div class="kittel-section"><p class="kittel-label">Kittel / TDNT</p><p class="lex-def lex-kittel-def">${kittelHtml}</p></div>` : ''}
    `;
  }

  function selectEntry(lemma: string, english: string, translit: string, inKittel: boolean, li: HTMLElement): void {
    if (selectedLemma === lemma) {
      clearSelection();
      return;
    }
    clearSelection();
    selectedLemma = lemma;

    document.querySelectorAll<HTMLElement>(`[data-lemma="${lemma}"]`)
      .forEach(el => el.classList.add('lemma-active'));

    minimap.show(positionMap.get(lemma) ?? []);
    li.classList.add('wl-item--selected');

    const show = (full: Parameters<typeof buildDefHtml>[4]) => {
      const html = buildDefHtml(lemma, english, translit, inKittel, full);
      detailPanel.innerHTML = html;
      bsContent.innerHTML = html;
    };
    show(null);
    lex.full(lemma)
      .then(full => { if (selectedLemma === lemma) show(full); })
      .catch(() => { if (selectedLemma === lemma) show({ bdag: '' }); });

    // Desktop panel
    if (detailPanel.hidden) {
      if (!detailPanel.style.height) detailPanel.style.height = '280px';
      detailPanel.hidden = false;
      hResizer.hidden = false;
    }

    // Mobile bottom sheet
    bottomSheet.classList.add('bs-open');
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clearSelection();
  }, { signal });

  const liByLemma = new Map<string, HTMLElement>();

  for (const entry of entries) {
    const li = document.createElement('li');
    li.className = 'wl-item';
    li.dataset.wlLemma = entry.lemma; // not data-lemma: that selector toggles .lemma-active
    liByLemma.set(entry.lemma, li);

    const kittelDot = entry.inKittel
      ? '<span class="wl-kittel" title="Kittel/TDNT entry">·K</span>' : '';

    li.innerHTML = `
      <div class="wl-row1">
        <span class="wl-english">${entry.english}</span>
        <span class="wl-lemma">${entry.lemma}${kittelDot}</span>
        <span class="wl-count">×${entry.count}</span>
      </div>
      <div class="wl-row2">
        <span class="wl-translit">${entry.translit}</span>
        <span class="wl-gloss">${entry.gloss}</span>
      </div>
    `;

    li.addEventListener('click', (e) => {
      e.stopPropagation();
      selectEntry(entry.lemma, entry.english, entry.translit, entry.inKittel, li);
    });

    list.appendChild(li);
  }

  return (lemma: string) => {
    const entry = entries.find(e => e.lemma === lemma);
    const li = liByLemma.get(lemma);
    if (entry && li) selectEntry(lemma, entry.english, entry.translit, entry.inKittel, li);
  };
}
