import type { LexiconEntry } from './types';

function formatDef(raw: string): string {
  let s = raw.trim();

  // If there are numbered senses, skip everything before sense 1 — BDAG often opens
  // with paragraphs of grammar notes (voc. forms, article usage, etc.) before the
  // first actual definition.
  const sense1 = s.search(/\b1 [a-zA-Z]/);
  if (sense1 > 0) s = s.slice(sense1);

  // Fallback: strip leading source parenthetical if no sense numbers found
  s = s
    .replace(/^\([^()[\]]*(?:\[[^\]]*\][^()[\]]*)*\)\s*\.?\s*/, '')
    .replace(/^prim\.\s+/, '');

  // Cap display length — stop cleanly after sense 2 or at ~900 chars
  if (s.length > 900) {
    const cut = s.indexOf('. 2 ', 300);
    s = cut > 0 ? s.slice(0, cut + 1) + ' …' : s.slice(0, 900) + '…';
  }

  // Escape HTML before adding markup
  s = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Break numbered senses onto their own lines
  s = s.replace(/([.)]) ([1-9]) ([a-z])/g, '$1<br><b class="lex-sense">$2</b> $3');
  s = s.replace(/^([1-9]) ([a-z])/, '<b class="lex-sense">$1</b> $2');

  // Dim parenthetical citations
  s = s.replace(/\(([^()]{2,120})\)/g, '<span class="lex-cite">($1)</span>');

  return s;
}

export class LexiconPanel {
  private panel: HTMLElement;
  private currentStrongs: string | null = null;

  constructor() {
    this.panel = document.createElement('div');
    this.panel.id = 'lex-panel';
    this.panel.hidden = true;
    document.body.appendChild(this.panel);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.hide();
    });

    document.addEventListener('click', (e) => {
      if (!this.panel.hidden && !this.panel.contains(e.target as Node)) {
        this.hide();
      }
    });
  }

  show(
    strongs: string,
    entry: LexiconEntry | undefined,
    inKittel: boolean,
    anchorEl: HTMLElement,
  ): void {
    if (this.currentStrongs === strongs) {
      this.hide();
      return;
    }
    this.currentStrongs = strongs;

    const lemmaStr = entry?.lemma ?? '';
    const translitStr = entry?.translit ?? '';
    const defHtml = entry?.def ? formatDef(entry.def) : '<em>no definition available</em>';

    this.panel.innerHTML = `
      <div class="lex-header">
        <span class="lex-lemma">${lemmaStr}</span>
        <span class="lex-translit">${translitStr}</span>
        <span class="lex-strongs">${strongs}</span>
        <button class="lex-close" aria-label="Close">✕</button>
      </div>
      <div class="lex-badges">
        ${inKittel ? '<span class="badge badge-kittel">Kittel</span>' : ''}
        <span class="badge badge-bdag">BDAG</span>
      </div>
      <div class="lex-def">${defHtml}</div>
    `;

    this.panel.querySelector('.lex-close')!.addEventListener('click', () => this.hide());
    this.panel.hidden = false;
    this.position(anchorEl);
  }

  hide(): void {
    this.panel.hidden = true;
    this.currentStrongs = null;
  }

  private position(anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    const panelWidth = 320;
    const margin = 8;

    let left = rect.left + window.scrollX;
    if (left + panelWidth > window.innerWidth - margin) {
      left = window.innerWidth - panelWidth - margin;
    }
    if (left < margin) left = margin;

    this.panel.style.left = `${left}px`;
    this.panel.style.top = `${rect.bottom + window.scrollY + 6}px`;
  }
}
