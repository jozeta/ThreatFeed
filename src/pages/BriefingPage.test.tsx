// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BriefingPage } from './BriefingPage';
import { localDayKey } from '../utils/date';

const state = vi.hoisted(() => ({ devices: [] as unknown[], platforms: null as unknown, platformsError: null as string | null, vulns: null as unknown, hidden: [] as string[] }));

vi.mock('../context/FeedContext', () => ({ useFeeds: () => ({ articles: [], feeds: [], cveIntel: {}, incidents: null }) }));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: { watchlistKeywords: [], stackKeywords: [], myDevices: state.devices, shownVulnVendors: null, hiddenVulnVendors: state.hidden } }) }));
vi.mock('../hooks/useVulns', () => ({ useVulns: () => state.vulns }));
vi.mock('../hooks/usePlatforms', () => ({ usePlatforms: () => ({ data: state.platforms, loading: !state.platforms && !state.platformsError, error: state.platformsError }) }));
vi.mock('../hooks/useOpenTrending', () => ({ useOpenTrending: () => ({ open: vi.fn(), clickHint: () => '' }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
function show() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<BriefingPage onOpenArticle={vi.fn()} onSearch={vi.fn()} />));
  return host;
}
const headings = (host: Element) => [...host.querySelectorAll('h2')].map((h) => h.textContent);

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  Object.assign(state, { devices: [], platforms: null, platformsError: null, vulns: null, hidden: [] });
});

describe('BriefingPage', () => {
  it('shows the KEV entries due this week and how the saved devices stand', () => {
    const today = localDayKey(new Date());
    state.vulns = { updatedAt: '', kev: [{ cve: 'CVE-2026-1', vendor: 'V', product: 'P', name: 'N', dateAdded: today, dueDate: today, ransomware: false, cwes: [] }], nvd: null, notable: [], advisories: [], epssTop: [] };
    state.devices = [{ id: 'd', platform: 'ios', label: 'Phone', version: '26.1' }];
    state.platforms = { generatedAt: '', updates: {}, android: [], eol: [], apple: [{ os: 'iOS', version: '26.1', name: 'iOS 26.1', date: today, cves: [], exploited: [] }] };
    const host = show();
    expect(headings(host)).toContain('Overdue and due this week1');
    expect([...host.querySelectorAll('a')].map((a) => a.textContent)).toContain('CVE-2026-1');
    expect([...host.querySelectorAll('li')].map((li) => li.textContent)).toContain('Phone · iOS 26.1 — up to date ✓');
  });

  it('says how to add a device when none is saved', () => {
    const host = show();
    expect(host.textContent).toContain('No saved devices');
    expect(headings(host).join()).not.toContain('due this week');
  });
});

describe('BriefingPage with data still missing', () => {
  const device = { id: 'd', platform: 'ios', label: 'Phone', version: '26.1' };
  const platforms = { generatedAt: '', updates: {}, android: [], eol: [], apple: [] };

  it('says platform data is loading, or that it could not be loaded', () => {
    state.devices = [device];
    expect(show().textContent).toContain('Loading platform data…');
    act(() => root?.unmount());
    state.platformsError = 'HTTP 500';
    const host = show();
    expect(host.textContent).toContain("Couldn't load platform data; device status unavailable.");
    expect(host.textContent).not.toContain('Loading platform data');
  });

  it('says exploited counts may be low until KEV has loaded', () => {
    state.devices = [device];
    state.platforms = platforms;
    expect(show().textContent).toContain('KEV not loaded: exploited counts may be low');
    act(() => root?.unmount());
    state.vulns = { updatedAt: '', kev: [], nvd: null, notable: [], advisories: [], epssTop: [] };
    expect(show().textContent).not.toContain('KEV not loaded');
  });

  it('leaves hidden vendors out of the due count, as the KEV tab does', () => {
    const today = localDayKey(new Date());
    const due = (cve: string, vendor: string) => ({ cve, vendor, product: 'P', name: 'N', dateAdded: today, dueDate: today, ransomware: false, cwes: [] });
    state.vulns = { updatedAt: '', kev: [due('CVE-2026-1', 'Shown'), due('CVE-2026-2', 'Hidden')], nvd: null, notable: [], advisories: [], epssTop: [] };
    state.hidden = ['Hidden'];
    const host = show();
    expect(headings(host)).toContain('Overdue and due this week1');
    expect([...host.querySelectorAll('a')].map((a) => a.textContent)).not.toContain('CVE-2026-2');
  });
});
