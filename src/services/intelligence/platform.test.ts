import { describe, expect, it } from 'vitest';
import type { KevEntry } from '../../types';
import { cvePlatforms, PLATFORMS } from './platform';

const kev = (vendor: string, product: string): KevEntry => ({ cve: 'CVE-2026-0001', vendor, product, name: '', dateAdded: '2026-01-01', ransomware: false, cwes: [] });

describe('cvePlatforms', () => {
  it('tags every Apple entry as Apple', () => {
    expect(cvePlatforms(kev('Apple', 'Multiple Products'))).toEqual(['apple']);
    expect(cvePlatforms(kev('apple', 'iOS, iPadOS, and macOS'))).toEqual(['apple']);
  });

  it('tags Android OS, Pixel, Samsung mobile and chipset entries naming Android', () => {
    expect(cvePlatforms(kev('Android', 'Framework'))).toEqual(['android']);
    expect(cvePlatforms(kev('Google', 'Pixel'))).toEqual(['android']);
    expect(cvePlatforms(kev('Google', 'Android'))).toEqual(['android']);
    expect(cvePlatforms(kev('Samsung', 'Mobile Devices'))).toEqual(['android']);
    expect(cvePlatforms(kev('Qualcomm', 'Android Kernel'))).toEqual(['android']);
  });

  it('leaves chipsets, other Samsung products and other Google products alone', () => {
    expect(cvePlatforms(kev('Qualcomm', 'Multiple Chipsets'))).toEqual([]);
    expect(cvePlatforms(kev('Arm', 'Mali GPU Kernel Driver'))).toEqual([]);
    expect(cvePlatforms(kev('Samsung', 'MagicINFO 9 Server'))).toEqual([]);
    expect(cvePlatforms(kev('Google', 'Brotli'))).toEqual([]);
    expect(cvePlatforms(kev('Microsoft', 'Windows'))).toEqual([]);
  });

  it('tags Chrome and Chromium components, including Skia and Dawn', () => {
    for (const product of ['Chromium V8', 'Chrome', 'Chromium Mojo', 'Chrome Blink', 'Skia', 'Dawn']) {
      expect(cvePlatforms(kev('Google', product))).toEqual(['chrome']);
    }
  });

  it('can tag both Android and Chrome', () => {
    expect(cvePlatforms(kev('Google', 'Chrome for Android UI'))).toEqual(['android', 'chrome']);
  });

  it('lists the platforms in display order', () => {
    expect(PLATFORMS.map((p) => p.id)).toEqual(['android', 'apple', 'chrome']);
  });
});
