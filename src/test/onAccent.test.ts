import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('text on the accent colour', () => {
  it('never hardcodes white: white on an amber accent is unreadable', () => {
    const offenders = Object.entries(sources)
      .filter(([file]) => !file.includes('.test.'))
      .flatMap(([file, text]) => text.split('\n')
        .filter((line) => /bg-theme-accent(?![-/])/.test(line) && /text-white/.test(line))
        .map((line) => `${file}: ${line.trim().slice(0, 100)}`));
    expect(offenders).toEqual([]);
  });
});
