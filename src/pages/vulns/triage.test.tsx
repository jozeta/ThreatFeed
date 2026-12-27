// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../../utils/date';
import type { CveTriage, KevEntry, UserSettings, VulnData } from '../../types';
import type { PlatformData } from '../../types/signals';

let settingsOver: Partial<UserSettings> = {};
const updateSettings = vi.fn();

vi.mock('../../services/intelligence/cvss', async (actual) => ({ ...(await actual<object>()), fetchCveDescription: vi.fn(async () => null) }));
vi.mock('../../services/intelligence/cveWatch', async (actual) => ({
  ...(await actual<object>()),
  fetchEpssHistory: vi.fn(async () => []),
  fetchEpssScores: vi.fn(async () => new Map()),
  loadWatchStore: vi.fn(async () => ({ seen: {} })),
  saveWatchStore: vi.fn(async () => {}),
}));
vi.mock('../../context/FeedContext', () => ({ useFeeds: () => ({ kevRemoved: null, ensureKevRemoved: vi.fn() }) }));
vi.mock('../../hooks/useVulns', () => ({ useVulns: () => null }));
vi.mock('../../hooks/usePlatforms', () => ({ usePlatforms: () => ({ data: null }) }));
vi.mock('../../hooks/useCveSignals', () => ({ useCveSignals: () => ({ data: null }) }));
vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: { ...actual.DEFAULT_SETTINGS, ...settingsOver }, updateSettings }) };
});

const { TriageControl } = await import('./TriageControl');
const { TriageChip } = await import('./TriageChip');
const { KevTab } = await import('./KevTab');
const { WatchingTab } = await import('./WatchingTab');
const { DeviceResult } = await import('./MyDevicesTab');
const { CvePanel } = await import('./CvePanel');
const { CvePanelHost } = await import('./CvePanelHost');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
async function render(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  settingsOver = {};
  updateSettings.mockReset();
  window.location.hash = '';
});

const set = (status: CveTriage['status'], note?: string): CveTriage => ({ status, updatedAt: '2026-12-27T13:05:00.000Z', ...(note ? { note } : {}) });
const button = (host: Element, text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('TriageControl', () => {
  const control = (triage: CveTriage | undefined, onChange: (next: CveTriage) => void) => (
    <TriageControl cve="CVE-2026-0001" triage={triage} onChange={onChange} />
  );

  it('sets a status with an ISO time, and offers no Clear or note until one is set', async () => {
    const onChange = vi.fn();
    const host = await render(control(undefined, onChange));
    for (const label of ['Not affected', 'Investigating', 'Patched', 'Exploited here']) {
      expect(button(host, label)!.getAttribute('aria-pressed')).toBe('false');
      expect(button(host, label)!.classList.contains('tap-44')).toBe(true);
    }
    expect(button(host, 'Clear')).toBeUndefined();
    expect(host.querySelector('input')!.disabled).toBe(true);
    act(() => button(host, 'Patched')!.click());
    expect(onChange).toHaveBeenCalledWith({ status: 'patched', updatedAt: expect.stringMatching(ISO) });
  });

  it('shows the current status and when it was set, and Clear writes a tombstone without the note', async () => {
    const onChange = vi.fn();
    const host = await render(control(set('investigating', 'checking'), onChange));
    expect(button(host, 'Investigating')!.getAttribute('aria-pressed')).toBe('true');
    const when = new Date('2026-12-27T13:05:00.000Z').toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    expect(host.textContent).toContain(`Set ${when}`);
    act(() => button(host, 'Clear')!.click());
    expect(onChange).toHaveBeenCalledWith({ status: 'cleared', updatedAt: expect.stringMatching(ISO) });
  });

  it('keeps focus on the status buttons after Clear removes itself', async () => {
    const Stateful = () => {
      const [triage, setTriage] = React.useState<CveTriage | undefined>(set('patched'));
      return <TriageControl cve="CVE-2026-0001" triage={triage?.status === 'cleared' ? undefined : triage} onChange={setTriage} />;
    };
    const host = await render(<Stateful />);
    const clear = button(host, 'Clear')!;
    act(() => clear.focus());
    act(() => clear.click());
    expect(button(host, 'Clear')).toBeUndefined();
    expect(document.activeElement).toBe(button(host, 'Patched'));
  });

  it('keeps the note field 44 px high and 16 px text on touch screens', async () => {
    const host = await render(control(set('patched'), vi.fn()));
    const classes = host.querySelector('input')!.className.split(' ');
    expect(classes).toContain('min-h-[44px]');
    expect(classes).not.toContain('sm:min-h-0');
    expect(classes).toContain('text-base');
  });

  it('keeps the note when the status changes', async () => {
    const onChange = vi.fn();
    const host = await render(control(set('investigating', 'checking'), onChange));
    act(() => button(host, 'Patched')!.click());
    expect(onChange).toHaveBeenCalledWith({ status: 'patched', note: 'checking', updatedAt: expect.stringMatching(ISO) });
  });

  it('saves the note on blur, cut to 280 characters', async () => {
    const onChange = vi.fn();
    const host = await render(control(set('patched'), onChange));
    const input = host.querySelector('input')!;
    expect(input.maxLength).toBe(280);
    type(input, 'x'.repeat(300));
    act(() => input.blur());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ status: 'patched', note: 'x'.repeat(280), updatedAt: expect.stringMatching(ISO) });
  });

  it('saves the note on Enter, and not at all when it is unchanged', async () => {
    const onChange = vi.fn();
    const host = await render(control(set('patched', 'done'), onChange));
    const input = host.querySelector('input')!;
    act(() => input.focus());
    act(() => input.blur());
    expect(onChange).not.toHaveBeenCalled();
    type(input, 'done on all hosts');
    act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].note).toBe('done on all hosts');
  });
});

describe('TriageChip', () => {
  it('names the status, and renders nothing without one', async () => {
    const host = await render(<><TriageChip triage={set('exploited')} /><TriageChip triage={undefined} /></>);
    expect(host.textContent).toBe('Exploited here');
    expect(host.children).toHaveLength(1);
  });

  it('shows the note as visible, truncated text that is part of the name', async () => {
    const host = await render(<TriageChip triage={set('investigating', 'waiting for the vendor')} />);
    expect(host.textContent).toBe('Triage: Investigating — note: waiting for the vendor');
    const note = host.querySelector('[title="waiting for the vendor"].truncate')!;
    expect(note.textContent).toContain('waiting for the vendor');
    expect([...note.classList].some((c) => c.startsWith('max-w-'))).toBe(true);
    expect(note.classList.contains('sr-only')).toBe(false);
    // Only the lead-ins are for screen readers
    expect([...host.querySelectorAll('.sr-only')].map((e) => e.textContent)).toEqual(['Triage: ', ' — note: ']);
  });

  it('renders nothing extra without a note', async () => {
    const host = await render(<TriageChip triage={set('patched')} />);
    expect(host.textContent).toBe('Patched');
    expect(host.querySelectorAll('span')).toHaveLength(1);
  });
});

describe('CvePanel triage', () => {
  it('has the status control below the watch toggle', async () => {
    const onTriage = vi.fn();
    await render(
      <CvePanel cve="CVE-2026-0001" vulns={null} news={[]} watched={false} triage={set('patched')} onTriage={onTriage} onToggleWatch={() => {}} onOpenArticle={() => {}} onClose={() => {}} />
    );
    expect(button(document.body, 'Patched')!.getAttribute('aria-pressed')).toBe('true');
    act(() => button(document.body, 'Not affected')!.click());
    expect(onTriage).toHaveBeenCalledWith(expect.objectContaining({ status: 'not-affected' }));
  });
});

describe('CvePanelHost triage', () => {
  it('writes under the upper-cased CVE and keeps the others', async () => {
    const other = set('investigating');
    settingsOver = { cveTriage: { 'CVE-2026-0009': other } };
    await render(<CvePanelHost cve="cve-2026-0001" articles={[]} onOpenArticle={() => {}} onClose={() => {}} />);
    act(() => button(document.body, 'Patched')!.click());
    expect(updateSettings).toHaveBeenCalledWith({
      cveTriage: { 'CVE-2026-0009': other, 'CVE-2026-0001': { status: 'patched', updatedAt: expect.stringMatching(ISO) } },
    });
  });
});

const today = localDayKey(Date.now());
const entry = (cve: string): KevEntry => ({ cve, vendor: 'Acme', product: 'Widget', name: cve, dateAdded: today, ransomware: false, cwes: [] });
const triaged: Record<string, CveTriage> = { 'CVE-2026-0001': set('patched'), 'CVE-2026-0002': set('cleared') };

describe('KevTab triage', () => {
  const tab = () => (
    <KevTab kev={[entry('CVE-2026-0001'), entry('CVE-2026-0002'), entry('CVE-2026-0003')]} kevRemoved={null}
      hiddenVendorCount={0} news={new Map()} exploits={{}} cweNames={{}} stackKeywords={[]} onOpenCve={() => {}} />
  );

  it('shows a chip on a triaged row', async () => {
    settingsOver = { cveTriage: triaged };
    const host = await render(tab());
    const row = [...host.querySelectorAll('tbody tr')].find((tr) => tr.textContent!.includes('CVE-2026-0001'))!;
    expect(row.textContent).toContain('Patched');
    expect(host.querySelector('ul.md\\:hidden li')!.textContent).toContain('Patched');
  });

  it('keeps only untriaged and cleared CVEs with ?only=untriaged', async () => {
    settingsOver = { cveTriage: triaged };
    window.location.hash = '#/vulns/kev?only=untriaged';
    const host = await render(tab());
    expect(host.textContent).not.toContain('CVE-2026-0001');
    expect(host.textContent).toContain('CVE-2026-0002');
    expect(host.textContent).toContain('CVE-2026-0003');
    const chip = button(host, 'Not triaged')!;
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    await act(async () => chip.click());
    expect(host.textContent).toContain('CVE-2026-0001');
  });
});

describe('KevTab flag toggles', () => {
  it('say whether they are on', async () => {
    window.location.hash = '#/vulns/kev?only=remote';
    const host = await render(
      <KevTab kev={[]} kevRemoved={null} hiddenVendorCount={0} news={new Map()} exploits={{}} cweNames={{}} stackKeywords={['acme']} onOpenCve={() => {}} />
    );
    const pressed = ['Public exploit', 'Remote · no login · no click', 'Automatable', 'My stack'].map((l) => button(host, l)!.getAttribute('aria-pressed'));
    expect(pressed).toEqual(['false', 'true', 'false', 'false']);
  });
});

describe('KevTab triage filters', () => {
  const gone = (cve: string) => ({ cve, vendor: 'Acme', product: 'Widget', name: 'gone', dateAdded: today, removedOn: today });
  const tab = () => (
    <KevTab kev={[]} kevRemoved={{ version: 1, generatedAt: '', removed: [gone('CVE-2026-0001'), gone('CVE-2026-0003')] }}
      hiddenVendorCount={0} news={new Map()} exploits={{}} cweNames={{}} stackKeywords={['acme']} onOpenCve={() => {}} />
  );

  it('applies ?only=untriaged to the removed list', async () => {
    settingsOver = { cveTriage: triaged };
    window.location.hash = '#/vulns/kev?only=untriaged';
    const host = await render(tab());
    act(() => button(host, '\u22121 removed')!.click());
    expect(host.textContent).toContain('CVE-2026-0003');
    expect(host.textContent).not.toContain('CVE-2026-0001');
  });

  it('gives the filter chips a 44 px touch target', async () => {
    const host = await render(tab());
    for (const label of ['Public exploit', 'Remote \u00b7 no login \u00b7 no click', 'Automatable', 'My stack', 'Not triaged', 'All platforms']) {
      expect(button(host, label)!.classList.contains('tap-44'), label).toBe(true);
    }
    const platforms = host.querySelectorAll('[aria-label="Platform"] button');
    expect([...platforms].every((b) => b.classList.contains('tap-44'))).toBe(true);
  });
});

describe('WatchingTab triage', () => {
  const tab = () => (
    <WatchingTab watched={['CVE-2026-0001', 'CVE-2026-0003']} vulns={null} cveIntel={{}} articles={[]} onWatch={() => {}} onUnwatch={() => {}} onOpenCve={() => {}} />
  );

  it('shows chips and filters to the CVEs without a status', async () => {
    settingsOver = { cveTriage: triaged };
    const host = await render(tab());
    const table = () => host.querySelector('tbody')!.textContent!;
    expect(table()).toContain('Patched');
    await act(async () => button(host, 'Not triaged')!.click());
    expect(window.location.hash).toContain('only=untriaged');
    expect(table()).not.toContain('CVE-2026-0001');
    expect(table()).toContain('CVE-2026-0003');
  });

  it('says so when every watched CVE has a status', async () => {
    settingsOver = { cveTriage: { ...triaged, 'CVE-2026-0003': set('investigating') } };
    window.location.hash = '#/vulns/watching?only=untriaged';
    const host = await render(tab());
    expect(host.textContent).toContain('Every watched CVE has a status.');
    expect(host.querySelector('table')).toBeNull();
    expect(button(host, 'Not triaged')).toBeDefined();
  });
  it('marks only the changes on screen as seen', async () => {
    const { loadWatchStore, saveWatchStore } = await import('../../services/intelligence/cveWatch');
    const before = { kev: false, articleIds: [] };
    vi.mocked(loadWatchStore).mockImplementation(async () => ({ seen: { 'CVE-2026-0001': { ...before }, 'CVE-2026-0003': { ...before } } }) as never);
    settingsOver = { cveTriage: triaged };
    window.location.hash = '#/vulns/watching?only=untriaged';
    const vulns = { kev: [entry('CVE-2026-0001'), entry('CVE-2026-0003')], notable: [], advisories: [], epssTop: [] } as unknown as VulnData;
    const host = await render(
      <WatchingTab watched={['CVE-2026-0001', 'CVE-2026-0003']} vulns={vulns} cveIntel={{}} articles={[]} onWatch={() => {}} onUnwatch={() => {}} onOpenCve={() => {}} />
    );
    await act(async () => button(host, ' Mark 1 change as seen')!.click());
    const saved = vi.mocked(saveWatchStore).mock.calls[0][0];
    expect(saved.seen['CVE-2026-0003'].kev).toBe(true);
    expect(saved.seen['CVE-2026-0001'].kev).toBe(false);
  });
});

describe('My devices triage', () => {
  it('shows a chip on an exploited CVE', async () => {
    const data = {
      generatedAt: '', updates: {}, android: [], eol: [],
      apple: [{ os: 'iOS', version: '27.3', name: 'iOS 27.3', date: '2026-12-14', cves: ['CVE-2026-0001'], exploited: ['CVE-2026-0001'] }],
    } as PlatformData;
    const host = await render(<DeviceResult platform="ios" label="" version="27.2" data={data} kevIds={new Set()} triage={triaged} onOpenCve={() => {}} />);
    expect(host.querySelector('li button')!.textContent).toContain('Patched');
  });
});
