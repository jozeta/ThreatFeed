import { describe, expect, it } from 'vitest';
import manifestRaw from '../../public/manifest.webmanifest?raw';
import html from '../../index.html?raw';

// Every file in public/ (the app's tsconfig has browser types only, so no node:fs)
const publicFiles = new Set(
  Object.keys(import.meta.glob('../../public/*', { query: '?url', eager: false })).map(p => p.replace('../../public/', ''))
);
const has = (src: string) => publicFiles.has(src.replace(/^\.?\//, ''));
const manifest = JSON.parse(manifestRaw) as { icons: { src: string; sizes: string; purpose?: string }[] };

describe('app icons (home screen and install)', () => {
  it('every icon the manifest lists exists in public/', () => {
    for (const icon of manifest.icons) expect(has(icon.src), icon.src).toBe(true);
  });

  it('the manifest has 192 and 512 px icons and a maskable one', () => {
    const sizes = manifest.icons.map(i => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(manifest.icons.some(i => i.purpose === 'maskable')).toBe(true);
  });

  it('the page links an apple-touch-icon that exists', () => {
    const m = html.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/);
    expect(m).not.toBeNull();
    expect(has(m![1])).toBe(true);
  });

  it('the check itself sees a missing file', () => {
    expect(has('./icon-does-not-exist.png')).toBe(false);
  });
});
