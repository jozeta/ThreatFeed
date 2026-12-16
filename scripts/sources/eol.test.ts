import { describe, expect, it } from 'vitest';
import { EOL_PRODUCTS, eolUrl, fetchEol, mapEolProduct } from './eol';
import type { EolEntry } from '../../src/types/signals';
import eolIos from './fixtures/eol-ios.json';
import eolPixel from './fixtures/eol-pixel.json';
import eolSamsung from './fixtures/eol-samsung-mobile.json';

const SINCE = '2018-12-16';

describe('mapEolProduct', () => {
  it('maps the releases of the last years, with a display label', () => {
    expect(mapEolProduct(structuredClone(eolIos), 'ios', SINCE)).toEqual([
      { product: 'ios', cycle: '27', label: 'iOS 27', eol: false, maintained: true },
      { product: 'ios', cycle: '26', label: 'iOS 26', eol: false, maintained: true },
      { product: 'ios', cycle: '17', label: 'iOS 17', eol: true, eolDate: '2025-05-13', maintained: false },
    ]);
  });

  it('does not repeat a product name the release label already has', () => {
    const pixel = mapEolProduct(structuredClone(eolPixel), 'pixel', SINCE)!;
    expect(pixel.map(e => e.label)).toEqual(['Pixel 11 Pro Fold', 'Pixel 11 Pro', 'Pixel 6 Pro']);
    expect(pixel[2]).toEqual({ product: 'pixel', cycle: '6pro', label: 'Pixel 6 Pro', eol: true, eolDate: '2026-10-01', maintained: false });
    expect(mapEolProduct(structuredClone(eolSamsung), 'samsung-mobile', SINCE)!.map(e => e.label)).toEqual(['Samsung W27', 'Samsung Galaxy F70 5G', 'Samsung Galaxy M04']);
  });

  it('returns null for something that is not a product, and skips malformed releases', () => {
    expect(mapEolProduct({ result: {} }, 'ios', SINCE)).toBeNull();
    expect(mapEolProduct('x', 'ios', SINCE)).toBeNull();
    const raw = { result: { releases: [{ name: '18', label: '18', releaseDate: '2024-09-16', isEol: 'no' }, { name: '', releaseDate: '2024-09-16' }, 'x', { name: '18', releaseDate: '2024-09-16', isEol: null, isMaintained: true, eolFrom: 'soon' }] } };
    expect(mapEolProduct(raw, 'ios', SINCE)).toEqual([{ product: 'ios', cycle: '18', label: 'iOS 18', eol: false, maintained: true }]);
  });
});

describe('fetchEol', () => {
  const ok: Record<string, unknown> = { ios: eolIos, pixel: eolPixel };

  it('skips products endoflife.date does not have and keeps the previous entries of a failed one', async () => {
    const previousSamsung: EolEntry = { product: 'samsung-mobile', cycle: 'galaxy-m04', label: 'Samsung Galaxy M04', eol: true, maintained: false };
    const out = await fetchEol(async url => {
      const product = EOL_PRODUCTS.find(p => eolUrl(p) === url)!;
      if (product === 'samsung-mobile') throw new Error('HTTP 502');
      if (!ok[product]) throw new Error('HTTP 404');
      return structuredClone(ok[product]);
    }, [previousSamsung], SINCE);
    expect(out.data.filter(e => e.product === 'ios')).toHaveLength(3);
    expect(out.data).toContainEqual(previousSamsung);
    expect(out.detail).toMatch(/samsung-mobile \(HTTP 502\)/);
    expect(out.detail).toMatch(/not listed: .*windows/);
  });

  it('fails when nothing could be read', async () => {
    await expect(fetchEol(async () => { throw new Error('HTTP 500'); }, [], SINCE)).rejects.toThrow(/HTTP 500/);
  });
});
