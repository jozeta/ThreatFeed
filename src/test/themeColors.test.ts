// @vitest-environment node
import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
// @ts-expect-error plain JS config without type declarations
import config from '../../tailwind.config.js';

async function utilities(classes: string): Promise<string> {
  const plugin = tailwindcss({ ...config, content: [{ raw: classes }] });
  const result = await postcss([plugin]).process('@tailwind utilities;', { from: undefined });
  return result.css;
}

const names = Object.keys((config as { theme: { extend: { colors: { theme: object } } } }).theme.extend.colors.theme);

describe('theme colours', () => {
  it('generate opacity modifier classes for every colour', async () => {
    for (const name of names) {
      const css = await utilities(`bg-theme-${name}/60`);
      expect(css, name).toContain(`color-mix(in srgb, var(--color-${name}) calc(0.6 * 100%), transparent)`);
    }
    expect(await utilities('border-theme-border/60 text-theme-text/90')).toContain('border-color: color-mix(');
  });

  it('keep plain classes as the bare variable', async () => {
    const css = await utilities('bg-theme-surface text-theme-text border-theme-border');
    expect(css).toContain('background-color: var(--color-surface)');
    expect(css).toContain('color: var(--color-text)');
    expect(css).toContain('border-color: var(--color-border)');
    expect(css).not.toContain('color-mix');
  });
});
