export class Minimap {
  private el: HTMLElement;

  constructor(container: HTMLElement, signal?: AbortSignal) {
    this.el = document.createElement('div');
    this.el.className = 'minimap';
    container.appendChild(this.el);

    // Scroll-viewport indicator
    const viewport = document.createElement('div');
    viewport.className = 'minimap-viewport';
    this.el.appendChild(viewport);

    const updateViewport = () => {
      const scrollFrac = window.scrollY / (document.body.scrollHeight - window.innerHeight || 1);
      const heightFrac = window.innerHeight / document.body.scrollHeight;
      viewport.style.top    = `${scrollFrac * 100}%`;
      viewport.style.height = `${heightFrac * 100}%`;
    };
    window.addEventListener('scroll', updateViewport, { passive: true, signal });
    updateViewport();

    this.el.addEventListener('click', (e) => {
      const rect = this.el.getBoundingClientRect();
      const frac = (e.clientY - rect.top) / rect.height;
      window.scrollTo({ top: frac * (document.body.scrollHeight - window.innerHeight), behavior: 'smooth' });
    });
  }

  /** positions: array of 0–1 fractions along the chapter */
  show(positions: number[]): void {
    // Remove old markers (keep the viewport indicator)
    this.el.querySelectorAll('.minimap-marker').forEach(m => m.remove());
    for (const pos of positions) {
      const m = document.createElement('div');
      m.className = 'minimap-marker';
      m.style.top = `${pos * 100}%`;
      this.el.appendChild(m);
    }
  }

  clear(): void {
    this.el.querySelectorAll('.minimap-marker').forEach(m => m.remove());
  }
}
