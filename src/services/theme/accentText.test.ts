import { describe, expect, it } from 'vitest';
import { accentTextColors, contrastRatio } from './accentText';

const LIGHT = ['#f7f8fa', '#ffffff'];
const DARK = ['#0b0d10', '#11151a', '#151a21'];
const PRESETS = ['#e11d48', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#f43f5e'];

const passes = (color: string, backgrounds: string[]) =>
  backgrounds.every((background) => contrastRatio(color, background) >= 4.5);

describe('accentTextColors', () => {
  it.each(PRESETS)('gives readable text for %s in both themes', (accent) => {
    const colors = accentTextColors(accent)!;
    expect(passes(colors.light, LIGHT)).toBe(true);
    expect(passes(colors.dark, DARK)).toBe(true);
  });

  it('lightens a near-black accent for dark surfaces', () => {
    expect(passes(accentTextColors('#050505')!.dark, DARK)).toBe(true);
  });

  it('darkens a near-white accent for the light page', () => {
    expect(passes(accentTextColors('#fefefe')!.light, LIGHT)).toBe(true);
  });

  it('keeps an accent that is already readable', () => {
    expect(accentTextColors('#050505')!.light).toBe('#050505');
    expect(accentTextColors('#fefefe')!.dark).toBe('#fefefe');
  });

  it('reads short hex and rejects anything that is not a hex colour', () => {
    expect(accentTextColors('#000')!.light).toBe('#000000');
    expect(accentTextColors('red')).toBeNull();
    expect(accentTextColors('#12345')).toBeNull();
  });
});
