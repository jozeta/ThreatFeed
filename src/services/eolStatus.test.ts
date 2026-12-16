import { describe, expect, it } from 'vitest';
import type { EolEntry } from '../types/signals';
import { deviceEol, eolBadge, findEol, osEol } from './eolStatus';

const e = (product: EolEntry['product'], cycle: string, label: string, eol: boolean, eolDate?: string): EolEntry =>
  ({ product, cycle, label, eol, maintained: !eol, ...(eolDate ? { eolDate } : {}) });

const data: EolEntry[] = [
  e('ios', '27', 'iOS 27', false),
  e('ios', '17', 'iOS 17', true, '2025-05-13'),
  e('macos', '26', 'macOS 26 (Tahoe)', false),
  e('macos', '13', 'macOS 13 (Ventura)', true, '2025-09-15'),
  e('macos', '10.15', 'macOS 10.15 (Catalina)', true, '2022-09-12'),
  e('android', '12.1', "Android 12.1 'Snow Cone v2' (aka 12L)", true, '2025-03-03'),
  e('android', '12', "Android 12 'Snow Cone'", true, '2025-03-03'),
  e('pixel', '6pro', 'Pixel 6 Pro', false, '2026-10-01'),
  e('pixel', '6', 'Pixel 6', false, '2026-10-01'),
  e('pixel', '5', 'Pixel 5', true, '2023-11-01'),
  e('iphone', 'air', 'iPhone 17 Air', false),
  e('iphone', '18-pro', 'iPhone 18 Pro', false),
  e('ipad', 'air-8-11', 'iPad Air 11-inch (M4)', false),
  e('ipad', 'air-7-11', 'iPad Air 11-inch (M3)', false),
  e('samsung-mobile', 'galaxy-s24', 'Samsung Galaxy S24', false, '2031-01-31'),
];

describe('findEol', () => {
  it('matches a label exactly, ignoring case, codenames and punctuation', () => {
    expect(findEol(data, 'macOS 13')?.cycle).toBe('13');
    expect(findEol(data, 'macos 13 ventura')?.cycle).toBe('13');
    expect(findEol(data, 'android 12')?.cycle).toBe('12');
    expect(findEol(data, 'Android 12.1')?.cycle).toBe('12.1');
  });
  it('finds the longest known name inside a longer one', () => {
    expect(findEol(data, "Johan's Pixel 6 Pro")?.cycle).toBe('6pro');
    expect(findEol(data, 'my pixel 6')?.cycle).toBe('6');
    expect(findEol(data, 'Work iPhone 18 Pro (blue)')?.cycle).toBe('18-pro');
    expect(findEol(data, 'Galaxy S24 at home')?.cycle).toBe('galaxy-s24');
  });
  it('reads the slug as a name too, but not an ambiguous short form', () => {
    expect(findEol(data, 'iPhone Air')?.cycle).toBe('air');
    expect(findEol(data, 'iPad Air 11-inch (M3)')?.cycle).toBe('air-7-11');
    expect(findEol(data, 'iPad Air 11-inch')).toBeUndefined(); // M3 or M4
  });
  it('limits the search to the given products and finds nothing for unknown names', () => {
    expect(findEol(data, 'iOS 17', ['macos'])).toBeUndefined();
    expect(findEol(data, 'Pixel 99')).toBeUndefined();
    expect(findEol(data, '')).toBeUndefined();
    expect(findEol(data, 'Pixel 6 Prototype')?.cycle).toBe('6'); // word-bounded: "pro" is not "prototype"
  });
});

describe('osEol', () => {
  it('finds an Apple OS by its major version', () => {
    expect(osEol(data, 'macOS', '13.7.8')?.label).toBe('macOS 13 (Ventura)');
    expect(osEol(data, 'macOS', 'macOS 13.7.8')?.label).toBe('macOS 13 (Ventura)'); // saved with an OS prefix
    expect(osEol(data, 'iOS', 'iOS 27.3')?.eol).toBe(false);
    expect(osEol(data, 'iOS', '27.3')?.eol).toBe(false);
    expect(osEol(data, 'iPadOS', '17.1')).toBeUndefined(); // no iPadOS entries in this data
    expect(osEol(data, 'macOS', '10.15.7')?.cycle).toBe('10.15');
    expect(osEol(data, 'Safari', '27.3')).toBeUndefined();
    expect(osEol(data, 'iOS', 'junk')).toBeUndefined();
  });
});

describe('deviceEol', () => {
  it('finds the OS line from the version and the device from its name', () => {
    expect(deviceEol(data, { id: '1', platform: 'ios', label: 'My iPhone 18 Pro', version: '17.4' })).toEqual({ os: data[1], device: data[11] });
    expect(deviceEol(data, { id: '2', platform: 'android', label: 'Pixel 5', version: '2023-11-01' })).toEqual({ device: data[9] });
    expect(deviceEol(data, { id: '3', platform: 'macos', label: 'Studio', version: '26.1' })).toEqual({ os: data[2] });
    // A Mac named after a phone is not that phone
    expect(deviceEol(data, { id: '4', platform: 'macos', label: 'Pixel 5', version: '26.1' }).device).toBeUndefined();
  });
});

describe('eolBadge', () => {
  it('says end of support or supported, with the date when known', () => {
    expect(eolBadge(data[3])).toEqual({ eol: true, text: 'End of support', title: 'macOS 13 (Ventura): no more security updates since 2025-09-15 (endoflife.date)' });
    expect(eolBadge(data[7])).toEqual({ eol: false, text: 'Supported', title: 'Pixel 6 Pro: security updates until 2026-10-01 (endoflife.date)' });
    expect(eolBadge(data[0]).title).toBe('iOS 27: still gets security updates (endoflife.date)');
  });
});
