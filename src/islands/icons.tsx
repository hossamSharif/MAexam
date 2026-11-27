// Inline SVG icons (no icon font). All decorative: aria-hidden.
import type { JSX } from 'preact';

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': 'true',
  focusable: 'false',
} as const;

type P = { class?: string };
const svg = (d: JSX.Element, cls = 'icon') => (p: P) => (
  <svg {...base} class={p.class ?? cls}>
    {d}
  </svg>
);

export const Check = svg(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const Cross = svg(<path d="M6 6l12 12M18 6L6 18" />);
export const Flag = svg(<path d="M5 21V4m0 0h11l-2 4 2 4H5" />);
/** Points to the inline end in LTR; `icon-dir` mirrors it in RTL. */
export const Next = svg(<path d="M9 6l6 6-6 6" />, 'icon icon-dir');
export const Prev = svg(<path d="M15 6l-6 6 6 6" />, 'icon icon-dir');
export const Clock = svg(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
);
export const Grid = svg(<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />);
export const Book = svg(<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zm0 0v13" />);
export const Dash = svg(<path d="M6 12h12" />);
