/** Shared icons, toasts and pointer feedback. */

const PATHS = {
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  split: 'M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM8 8l12 10M8 16L20 6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  fit: 'M8 7l-5 5 5 5M16 7l5 5-5 5M3 12h18',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  folder: 'M3 6h6l2 2h10v11H3z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 13l4 4L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  wand: 'M4 20L16 8M14 6l4 4M18 3v3M21 6h-3M8 4v2M9 5H7',
  spark: 'M11 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  type: 'M5 7V5h14v2M12 5v14M9 19h6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  wind: 'M3 8h11a3 3 0 10-3-3M3 12h16a3 3 0 11-3 3M3 16h7',
  bubble: 'M12 20a8 8 0 100-16 8 8 0 000 16zM9 9h.01',
  cursor: 'M5 4l14 7-6 2-2 6z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  rise: 'M4 17l6-6 4 4 6-8M15 7h5v5',
  bell: 'M6 16V10a6 6 0 0112 0v6l2 2H4zM10 21h4',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={`icon i-${name}`} viewBox="0 0 24 24" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function toast(message: string) {
  let host = document.querySelector('.toasts');
  if (!host) {
    host = document.body.appendChild(document.createElement('div'));
    host.className = 'toasts';
    host.setAttribute('role', 'status');
  }
  const note = host.appendChild(document.createElement('p'));
  note.textContent = message;
  setTimeout(() => note.remove(), 1800);
}

/** A soft light follows the pointer across any button. */
export function startGlow() {
  const move = (e: PointerEvent) => {
    const button = (e.target as Element).closest?.('button') as HTMLElement | null;
    if (!button) return;
    const box = button.getBoundingClientRect();
    button.style.setProperty('--mx', `${e.clientX - box.left}px`);
    button.style.setProperty('--my', `${e.clientY - box.top}px`);
  };
  addEventListener('pointermove', move);
  return () => removeEventListener('pointermove', move);
}
