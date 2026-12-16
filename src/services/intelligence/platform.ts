import type { KevEntry } from '../../types';

export type CvePlatform = 'android' | 'apple' | 'chrome';

export const PLATFORMS: readonly { id: CvePlatform; label: string }[] = [
  { id: 'android', label: 'Android' },
  { id: 'apple', label: 'Apple' },
  { id: 'chrome', label: 'Chrome' },
];

const CHROME_PRODUCT = /^(chrome|chromium|skia|dawn)\b/i;

/**
 * Which phone/browser platform a KEV entry is about, from the catalog's vendor and product names. Android covers
 * Google's Android and Pixel entries, Samsung mobile devices and any entry (chipsets included) whose product names
 * Android; plain chipset entries ("Qualcomm Multiple Chipsets") stay untagged, since they aren't only phones.
 */
export function cvePlatforms(entry: Pick<KevEntry, 'vendor' | 'product'>): CvePlatform[] {
  const vendor = entry.vendor.trim().toLowerCase();
  const product = entry.product.trim();
  const out: CvePlatform[] = [];
  if (
    vendor === 'android' ||
    /\bandroid\b/i.test(product) ||
    (vendor === 'google' && /^pixel\b/i.test(product)) ||
    (vendor === 'samsung' && /\bmobile\b/i.test(product))
  ) out.push('android');
  if (vendor === 'apple') out.push('apple');
  if (vendor === 'google' && CHROME_PRODUCT.test(product)) out.push('chrome');
  return out;
}
