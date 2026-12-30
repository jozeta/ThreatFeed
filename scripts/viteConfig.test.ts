// @vitest-environment node
import { describe, expect, it } from 'vitest';
import config from '../vite.config';

describe('dev server', () => {
  it('listens only on this machine unless --host is given', () => {
    const host = (config as { server?: { host?: unknown } }).server?.host;
    expect(host === undefined || host === 'localhost' || host === '127.0.0.1').toBe(true);
  });
});
