import type { Chapter, Token, LexiconData } from './types';
import { isHighlighted } from './coloring';

function tokenNode(
  token: Token,
  lex: LexiconData,
  onLemmaClick: (lemma: string) => void,
  colors: Map<string, string>,
  varied: Set<string>,
): Node {
  if (!isHighlighted(token, lex)) return document.createTextNode(token.text);

  const span = document.createElement('span');
  span.className = 'lemma-word';
  span.dataset.lemma = token.lemma!;
  const color = colors.get(token.lemma!);
  if (color) span.style.setProperty('--lemma-bg', color);
  if (varied.has(token.lemma!)) span.dataset.varied = '';

  const entry = lex.defs[token.lemma!];
  const parts: string[] = [];
  if (token.lemma) parts.push(token.lemma);
  if (entry?.translit) parts.push(`(${entry.translit})`);
  if (parts.length) span.title = parts.join(' ');

  span.textContent = token.text;

  span.addEventListener('click', (e) => {
    e.stopPropagation();
    onLemmaClick(token.lemma!);
  });

  return span;
}

export function renderChapter(
  chapter: Chapter,
  container: HTMLElement,
  lex: LexiconData,
  onLemmaClick: (lemma: string) => void,
  colors: Map<string, string>,
  varied: Set<string>,
): void {
  const h1 = document.createElement('h1');
  h1.className = 'chapter-title';
  h1.textContent = `${chapter.reference.book} ${chapter.reference.chapter}`;
  container.appendChild(h1);

  const label = document.createElement('p');
  label.className = 'translation-label';
  label.textContent = chapter.translation;
  container.appendChild(label);

  for (const verse of chapter.verses) {
    const p = document.createElement('p');
    p.className = 'verse';

    const sup = document.createElement('sup');
    sup.className = 'verse-num';
    sup.textContent = String(verse.number);
    p.appendChild(sup);

    for (let i = 0; i < verse.tokens.length; i++) {
      const token = verse.tokens[i];
      p.appendChild(tokenNode(token, lex, onLemmaClick, colors, varied));

      if (i < verse.tokens.length - 1) {
        const next = verse.tokens[i + 1].text;
        if (!/^[,;:.?!'"]/.test(next)) {
          p.appendChild(document.createTextNode(' '));
        }
      }
    }

    container.appendChild(p);
  }
}
