/**
 * What the New Year hangs on the interface, as SVG. The logo is drawn 100 units high per size of
 * its font, so the things keep their places on letters of any size.
 */
export interface Shape {
  /** The visible part: left, top, width, height. */
  box: readonly [left: number, top: number, width: number, height: number];
  body: string;
}

const LOGO_BOX = [-20, -30, 600, 180] as const;

/** Snow on the letters, a wire for the lamps, a toy instead of the letter O and a hat. */
const THINGS = `
  <defs>
  <radialGradient id="glass" cx=".34" cy=".3" r=".8">
  <stop offset="0" stop-color="#ff9a9f"/>
  <stop offset=".25" stop-color="#ff3348"/>
  <stop offset="1" stop-color="#7d0a1b"/>
  </radialGradient>
  </defs>
  <g transform="translate(-8 -22.5) scale(2)">
  <path d="M63 23 q0 -6 6 -6 q4 -4 5 -1 q5 -3 6 1 q5 1 4 6 q-2 5 -5 1 q-3 6 -7 0 q-4 4 -7 0 q-5 5 -8 -1z" fill="#e6f1ff"/>
  </g>
  <g transform="translate(-10 -22.5) scale(2)">
  <path d="M90 23 q0 -6 6 -6 q4 -4 4 -1 q5 -3 5 1 q5 1 4 6 q-2 5 -5 1 q-3 6 -7 0 q-4 4 -7 0 q-5 5 -8 -1z" fill="#e6f1ff"/>
  </g>
  <g transform="translate(-16 -22.5) scale(2)">
  <path d="M177 23 q0 -6 6 -6 q4 -4 4 -1 q5 -3 6 1 q5 1 4 6 q-2 5 -5 1 q-3 6 -7 0 q-4 4 -7 0 q-5 5 -8 -1z" fill="#e6f1ff"/>
  </g>
  <g transform="translate(-20 -22.5) scale(2)">
  <path d="M236 23 q0 -6 6 -6 q2 -2 3 0 q5 -3 0 1 q5 1 4 6 q-2 5 -5 1 q-3 6 -7 0 q-4 4 -7 0 q-5 5 -8 -1z" fill="#e6f1ff"/>
  </g>
  <g transform="translate(0 -17.6) scale(1.92)">
  <path d="M4 70 q36 14 72 0 q36 14 72 0 q36 14 72 0 q36 14 72 0" fill="none" stroke="#3f7a52" stroke-width="2"/>
  </g>
  <g transform="translate(27.8 -20.4) scale(1.8)">
  <circle cx="219" cy="18" r="4" fill="none" stroke="#ffc747" stroke-width="2.4"/>
  <rect x="213" y="21" width="12" height="7" rx="1.5" fill="#ffc747"/>
  <circle cx="219" cy="43" r="16" fill="url(#glass)"/>
  <path d="M203.5 41 l5 6 5 -6 5.5 6 5 -6 5 6 5.5 -6" fill="none" stroke="#fff1c4" stroke-width="2.4"/>
  </g>
  <g transform="translate(-4 -22.5) scale(2)">
  <path d="M-3 25 C0 6 14 -4 33 1 C26 5 27 13 30 21z" fill="#d81f36"/>
  <rect x="-6" y="19" width="39" height="9" rx="4.5" fill="#f4f8ff"/>
  <circle cx="35" cy="3" r="5" fill="#f4f8ff"/>
  </g>`;

const LAMP_COLORS = ['#ff3d38', '#ffc747', '#4dff73', '#59a6ff'] as const;
const LAMP_HEIGHTS = [74.2, 79.6, 78.4] as const;

/** Every second lamp of the wire, so the two halves can shine in turn. */
function lamps(first: 0 | 1): string {
  const circles: string[] = [];
  for (let i = first; i < 13; i += 2) {
    const [y, color] = [LAMP_HEIGHTS[i % 3]!, LAMP_COLORS[i % 4]!];
    circles.push(`<circle cx="${4 + i * 24}" cy="${y}" r="3.6" fill="${color}"/>`);
  }
  return `<g transform="translate(0 -17.6) scale(1.92)">${circles.join('')}</g>`;
}

export const FESTIVE = {
  things: { box: LOGO_BOX, body: THINGS },
  evenLamps: { box: LOGO_BOX, body: lamps(0) },
  oddLamps: { box: LOGO_BOX, body: lamps(1) },
  letter: {
    box: [0, 0, 62, 48],
    body: `
  <rect x="1" y="3" width="60" height="42" rx="4" fill="#fff4dc"/>
  <path d="M2 43 25 23h12l23 20" fill="none" stroke="#d9b98a" stroke-width="2"/>
  <path d="M2 5 31 29 60 5z" fill="#ffe3b0" stroke="#d9b98a" stroke-width="2" stroke-linejoin="round"/>
  <circle cx="31" cy="27" r="8.5" fill="#d81f36"/>
  <path d="M31 21.5v11M26.2 24.2l9.600 5.600M35.8 24.2l-9.600 5.600" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`,
  },
} as const satisfies Record<string, Shape>;
export type FestiveName = keyof typeof FESTIVE;
