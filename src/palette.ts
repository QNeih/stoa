/**
 * The fixed goal palette: sixteen muted, earthy tones, the first eight picked for separation between
 * neighbours in this order (also under colour-vision deficiency). Every colour stands out at 3:1 or more on the
 * dark chart surface; on the light surface they stay below 3:1, so charts must also name their series.
 * Text on a coloured fill uses the dark text colour. A goal stores the key, never the hex value.
 */
export const PALETTE = {
  rose: "#d4959b",
  lime: "#b5b86f",
  amber: "#d4a24c",
  mint: "#7fbfa8",
  lavender: "#a99bc4",
  peach: "#dcb99a",
  sky: "#7fa6c4",
  sage: "#98b08f",
  coral: "#d38468",
  gold: "#d0bb68",
  aqua: "#6fb0b4",
  periwinkle: "#8e9cc8",
  orchid: "#c08fb0",
  apricot: "#d7966a",
  pistachio: "#a5bf7e",
  steel: "#a1aab4",
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** Palette keys in their fixed order; new goals take the first one no active goal uses. */
export const PALETTE_KEYS = Object.keys(PALETTE) as PaletteKey[];

/** Chart surfaces: the card colour of the light and the dark theme (see style.css). */
export const CHART_BACKGROUND = { light: "#ffffff", dark: "#1b1e22" } as const;

/** Text colours a label on a coloured fill can use. */
export const TEXT = { white: "#ffffff", dark: "#1f2933" } as const;

export const isPaletteKey = (s: string): s is PaletteKey => Object.hasOwn(PALETTE, s);

/** WCAG 2 contrast ratio between two #rrggbb colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The text colour (white or dark) that reads best on a palette colour. */
export function textOn(key: PaletteKey): string {
  const fill = PALETTE[key];
  return contrastRatio(fill, TEXT.dark) >= contrastRatio(fill, TEXT.white) ? TEXT.dark : TEXT.white;
}

/** Simple string hash, so a goal without a colour always gets the same one. */
function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** The colour a goal shows: its own key, or for a goal without one a fixed pick from its id. */
export function goalColor(goal: { id: string; color: PaletteKey | "" }): PaletteKey {
  // Over the first eight only, so a goal without a colour keeps the one it had before the palette grew.
  return goal.color || PALETTE_KEYS[hash(goal.id) % 8];
}

/** The colour for a new goal: the first key no active goal uses, else the least used one. */
export function nextColor(goals: { color: PaletteKey | ""; archived: boolean }[]): PaletteKey {
  const uses = new Map(PALETTE_KEYS.map((k) => [k, 0]));
  for (const g of goals) if (!g.archived && g.color) uses.set(g.color, uses.get(g.color)! + 1);
  return PALETTE_KEYS.reduce((best, k) => (uses.get(k)! < uses.get(best)! ? k : best));
}

const SHADE_LIGHTER = 0.5;
const SHADE_DARKER = 0.3;

const mix = (hex: string, to: number, t: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + to * t).toString(16).padStart(2, "0")).join("");

/** `count` shades of one #rrggbb colour by rank: the colour itself first, then alternately lighter and darker steps spread inside a fixed band. */
export function shades(hex: string, count: number): string[] {
  const lighter = Math.ceil((count - 1) / 2);
  const darker = Math.floor((count - 1) / 2);
  return Array.from({ length: count }, (_, i) => {
    if (i === 0) return hex;
    const step = Math.ceil(i / 2);
    return i % 2 === 1 ? mix(hex, 255, (SHADE_LIGHTER * step) / lighter) : mix(hex, 0, (SHADE_DARKER * step) / darker);
  });
}

/** The #rrggbb a series draws in: a resolved colour as it is, else the palette colour of its key. */
export function resolveColor(g: { id: string; color: PaletteKey | "" | `#${string}` }): string {
  return g.color.startsWith("#") ? g.color : PALETTE[goalColor({ id: g.id, color: g.color as PaletteKey | "" })];
}
