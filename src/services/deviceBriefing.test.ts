import { describe, expect, it } from 'vitest';
import { deviceBriefingLines } from './deviceBriefing';
import type { MyDevice } from '../types';
import type { AppleRelease, PlatformData } from '../types/signals';

const release = (version: string, cves: string[], exploited: string[] = []): AppleRelease =>
  ({ os: 'iOS', version, name: `iOS ${version}`, date: '2026-11-01', cves, exploited });

const platforms: PlatformData = {
  generatedAt: '2026-12-27T00:00:00Z',
  updates: {},
  apple: [
    release('26.3', ['CVE-2026-3', 'CVE-2026-4']),
    release('26.2', ['CVE-2026-2'], ['CVE-2026-2']),
    release('26.1', ['CVE-2026-1']),
    { ...release('26.0', []), os: 'macOS' },
  ],
  android: [{ month: '2026-12', url: 'https://example.com', cves: [{ id: 'CVE-2026-9', spl: '2026-12-05' }] }],
  eol: [],
};

const device = (version: string, platform: MyDevice['platform'] = 'ios', label = 'Phone'): MyDevice => ({ id: `${platform}-${version}`, platform, label, version });
const line = (d: MyDevice, kev: string[] = [], data: PlatformData = platforms) => deviceBriefingLines([d], data, new Set(kev))[0];

describe('deviceBriefingLines', () => {
  it('is urgent when exploited fixes are missing, naming the newest release that fixes one', () => {
    expect(line(device('26.1'))).toEqual({ id: 'ios-26.1', label: 'Phone', tone: 'urgent', text: 'Phone · iOS 26.1 — 1 exploited CVE fixed in 26.2: update' });
    expect(line(device('26.1'), ['CVE-2026-3']).text).toBe('Phone · iOS 26.1 — 2 exploited CVEs fixed in 26.3: update');
  });

  it('is behind when only other fixes are missing', () => {
    expect(line(device('26.2'))).toMatchObject({ tone: 'behind', text: 'Phone · iOS 26.2 — 2 security fixes missing (latest 26.3)' });
  });

  it('is ok when up to date', () => {
    expect(line(device('26.3'))).toMatchObject({ tone: 'ok', text: 'Phone · iOS 26.3 — up to date ✓' });
  });

  it('calls a version line without releases likely unsupported', () => {
    expect(line(device('12.0'))).toMatchObject({ tone: 'behind', text: 'Phone · iOS 12.0 — no security updates for this version in 2 years: likely unsupported' });
  });

  it('says there is no release data, not unsupported, when the data has none for the OS', () => {
    const data = { ...platforms, apple: platforms.apple.filter(r => r.os === 'iOS') };
    expect(line(device('26.0', 'macos', 'Mac'), [], data)).toMatchObject({ tone: 'unknown', text: 'Mac · macOS 26.0 — no release data for macOS' });
    expect(line(device('26.1'), [], { ...platforms, apple: [] })).toMatchObject({ tone: 'unknown', text: 'Phone · iOS 26.1 — no release data for iOS' });
  });

  it('is unknown for a version that does not read', () => {
    expect(line(device('latest'))).toMatchObject({ tone: 'unknown', text: 'Phone · iOS latest — version not recognised' });
  });

  it('says an update is available when it lists no CVEs', () => {
    const data = { ...platforms, apple: [release('26.4', []), ...platforms.apple] };
    expect(line(device('26.3'), [], data)).toMatchObject({ tone: 'behind', text: 'Phone · iOS 26.3 — update available (26.4)' });
  });

  it('names macOS and Android, the latter by patch level', () => {
    expect(line(device('26.0', 'macos', 'Mac')).text).toBe('Mac · macOS 26.0 — up to date ✓');
    expect(line(device('2026-11-05', 'android', 'Droid')).text).toBe('Droid · Android 2026-11-05 — 1 security fix missing (latest 2026-12-05)');
    expect(line(device('2026-11-05', 'android', 'Droid'), ['CVE-2026-9'])).toMatchObject({ tone: 'urgent', text: 'Droid · Android 2026-11-05 — 1 exploited CVE fixed in 2026-12-05: update' });
    expect(line(device('2026-12-05', 'android', 'Droid')).tone).toBe('ok');
  });

  it('does not call an Android device up to date when there are no bulletins to compare with', () => {
    expect(line(device('2026-11-05', 'android'), [], { ...platforms, android: [] }).tone).toBe('unknown');
  });

  it('is empty without platform data', () => {
    expect(deviceBriefingLines([device('26.1')], null, new Set())).toEqual([]);
  });
});
