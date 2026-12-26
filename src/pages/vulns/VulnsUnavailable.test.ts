import { describe, expect, it } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VulnsUnavailable, vulnsState } from './VulnsUnavailable';

const vulns = { kev: [] } as never;

describe('vulnsState', () => {
  it('is ready once the data is there, whatever the last request did', () => {
    expect(vulnsState(vulns, 'failed', true)).toBe('ready');
    expect(vulnsState(vulns, 'loading', false)).toBe('ready');
  });
  it('is loading before and while the file is fetched', () => {
    expect(vulnsState(null, 'idle', true)).toBe('loading');
    expect(vulnsState(null, 'loading', true)).toBe('loading');
    expect(vulnsState(null, 'loading', false)).toBe('loading');
  });
  it('is failed when the fetch failed with a snapshot in use, and no-snapshot without one', () => {
    expect(vulnsState(null, 'failed', true)).toBe('failed');
    expect(vulnsState(null, 'failed', false)).toBe('no-snapshot');
  });
});

describe('VulnsUnavailable', () => {
  const noData = h('p', null, 'The CISA KEV catalog arrives with the server snapshot');
  it('shows loading, an error with Retry, or the no-snapshot message', () => {
    const loading = renderToStaticMarkup(h(VulnsUnavailable, { state: 'loading', onRetry: () => {}, noData }));
    expect(loading).toContain('Loading');
    expect(loading).not.toContain('server snapshot');
    const failed = renderToStaticMarkup(h(VulnsUnavailable, { state: 'failed', onRetry: () => {}, noData }));
    expect(failed).toContain('be loaded');
    expect(failed).toContain('Retry');
    expect(failed).not.toContain('server snapshot');
    expect(renderToStaticMarkup(h(VulnsUnavailable, { state: 'no-snapshot', onRetry: () => {}, noData }))).toContain('server snapshot');
  });
});
