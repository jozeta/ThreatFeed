// Accent-coloured text must reach 4.5:1 (WCAG) on every surface of its theme, whatever accent is chosen

type Rgb = [number, number, number];

// The page, surface and card colours SettingsContext sets for each theme
const LIGHT_BACKGROUNDS = ['#f7f8fa', '#ffffff'];
const DARK_BACKGROUNDS = ['#0b0d10', '#11151a', '#151a21'];
const MIN_CONTRAST = 4.5;
const STEPS = 50;

function parseHex(color: string): Rgb | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

const toHex = (rgb: Rgb) => '#' + rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('');

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [low, high] = [a, b].map((color) => luminance(parseHex(color) ?? [0, 0, 0])).sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

// The accent mixed toward black or white, only as far as the backgrounds need
function readable(accent: Rgb, toward: number, backgrounds: string[]): string {
  let color = toHex(accent);
  for (let step = 1; step <= STEPS; step++) {
    if (backgrounds.every((background) => contrastRatio(color, background) >= MIN_CONTRAST)) break;
    color = toHex(accent.map((channel) => Math.round(channel + (toward - channel) * (step / STEPS))) as Rgb);
  }
  return color;
}

/** Text colours for the light and dark theme, or null when the accent isn't a hex colour */
export function accentTextColors(accent: string): { light: string; dark: string } | null {
  const rgb = parseHex(accent);
  if (!rgb) return null;
  return { light: readable(rgb, 0, LIGHT_BACKGROUNDS), dark: readable(rgb, 255, DARK_BACKGROUNDS) };
}

/** Black or white, whichever reads better on a solid accent background; null when the accent isn't a hex colour */
export function onAccentColor(accent: string): string | null {
  if (!parseHex(accent)) return null;
  return contrastRatio('#000000', accent) >= contrastRatio('#ffffff', accent) ? '#000000' : '#ffffff';
}
