/**
 * End-of-support status from endoflife.date (data/platforms.json `eol`): finds the entry for an Apple OS version or a
 * device name. Names are matched loosely (case, punctuation, codenames), but never to a guess between two entries.
 */
import type { MyDevice } from '../types';
import type { AppleRelease, EolEntry } from '../types/signals';

type Product = EolEntry['product'];

const DISPLAY: Record<Product, string> = {
  ios: 'iOS', ipados: 'iPadOS', macos: 'macOS', android: 'Android', iphone: 'iPhone', ipad: 'iPad', pixel: 'Pixel',
  'samsung-mobile': 'Samsung', windows: 'Windows', chrome: 'Chrome',
};

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').replace(/(^|\s)\.+|\.+(\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
// Without the parts that are only a nickname: "(Ventura)", "'Snow Cone'", "(aka 12L)"
const withoutNicknames = (s: string) => s.replace(/\([^)]*\)/g, ' ').replace(/(['"‘’“”])[^'"‘’“”]*\1|‘[^’]*’|“[^”]*”/g, ' ');

/** Every name an entry goes by, normalised */
function keysOf(entry: EolEntry): string[] {
  const cycle = entry.cycle.replace(/-/g, ' ');
  const keys = [words(entry.label), words(withoutNicknames(entry.label)), words(`${DISPLAY[entry.product]} ${cycle}`)];
  // A slug like "galaxy-s24" names the device on its own; "17" or "air" alone would match too much
  const c = words(cycle);
  if (c.length >= 4 && /[a-z]/.test(c) && /\d/.test(c)) keys.push(c);
  return [...new Set(keys.filter(Boolean))];
}

/**
 * The entry a name refers to: an exact match of any of its names first, otherwise the longest of its names found in
 * the text as whole words ("Johan's Pixel 6 Pro" → Pixel 6 Pro). A name two entries share is ignored.
 */
export function findEol(eol: EolEntry[], text: string, products?: Product[]): EolEntry | undefined {
  const q = words(text);
  if (!q) return undefined;
  const byKey = new Map<string, EolEntry | null>(); // null: shared by two entries
  for (const entry of eol) {
    if (products && !products.includes(entry.product)) continue;
    for (const key of keysOf(entry)) {
      const had = byKey.get(key);
      byKey.set(key, had === undefined || had === entry ? entry : null);
    }
  }
  const exact = byKey.get(q);
  if (exact) return exact;
  let best: { key: string; entry: EolEntry } | undefined;
  const padded = ` ${q} `;
  for (const [key, entry] of byKey) {
    if (entry && padded.includes(` ${key} `) && (!best || key.length > best.key.length)) best = { key, entry };
  }
  return best?.entry;
}

const OS_PRODUCT: Partial<Record<AppleRelease['os'], Product>> = { iOS: 'ios', iPadOS: 'ipados', macOS: 'macos' };

/** The support entry of an Apple OS's major version ("macOS", "13.7.8" → macOS 13); macOS 10.x goes by 10.x */
export function osEol(eol: EolEntry[], os: AppleRelease['os'], version: string): EolEntry | undefined {
  const product = OS_PRODUCT[os];
  // Versions may be saved with the OS name in front ("macOS 13.7.8", "iPadOS 17.1"), as the device check accepts them
  const m = /^(?:[a-z]+\s+)?(\d+)(?:\.(\d+))?/i.exec(version.trim());
  if (!product || !m) return undefined;
  const major = os === 'macOS' && m[1] === '10' && m[2] ? `10.${m[2]}` : m[1];
  const q = words(`${DISPLAY[product]} ${major}`);
  return eol.find(e => e.product === product && keysOf(e).includes(q));
}

const DEVICE_PRODUCTS: Record<MyDevice['platform'], Product[]> = { ios: ['iphone', 'ipad'], macos: [], android: ['pixel', 'samsung-mobile'] };

/** Support status of a saved device: its OS line (Apple, from the version) and the device itself (from its name) */
export function deviceEol(eol: EolEntry[], device: MyDevice): { os?: EolEntry; device?: EolEntry } {
  const out: { os?: EolEntry; device?: EolEntry } = {};
  if (device.platform !== 'android') {
    const os = osEol(eol, device.platform === 'ios' ? 'iOS' : 'macOS', device.version);
    if (os) out.os = os;
  }
  const products = DEVICE_PRODUCTS[device.platform];
  const found = products.length ? findEol(eol, device.label, products) : undefined;
  if (found) out.device = found;
  return out;
}

export function eolBadge(entry: EolEntry): { eol: boolean; text: string; title: string } {
  if (entry.eol) {
    return { eol: true, text: 'End of support', title: `${entry.label}: no more security updates${entry.eolDate ? ` since ${entry.eolDate}` : ''} (endoflife.date)` };
  }
  return { eol: false, text: 'Supported', title: `${entry.label}: ${entry.eolDate ? `security updates until ${entry.eolDate}` : 'still gets security updates'} (endoflife.date)` };
}
