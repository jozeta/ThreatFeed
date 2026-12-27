import { describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PlatformData } from '../../types/signals';
import { DEFAULT_SETTINGS } from '../../context/SettingsContext';

vi.mock('../../context/SettingsContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: actual.DEFAULT_SETTINGS, updateSettings: () => {}, updateSetting: () => {}, resetSettings: () => {} }) };
});

import { ApplePatchesTab } from './ApplePatchesTab';
import { AndroidPatchesTab } from './AndroidPatchesTab';
import { DeviceResult, MyDevicesTab } from './MyDevicesTab';

const data: PlatformData = {
  generatedAt: '2026-12-16T06:00:00.000Z',
  updates: { apple: '2026-12-16T06:00:00.000Z' },
  apple: [
    { os: 'iOS', version: '27.3', name: 'iOS 27.3 and iPadOS 27.3', date: '2026-12-14', url: 'https://support.apple.com/en-us/150141', cves: ['CVE-2026-0001', 'CVE-2026-0002'], exploited: ['CVE-2026-0001'] },
    { os: 'macOS', version: '13.7.8', name: 'macOS Ventura 13.7.8', date: '2026-12-14', cves: ['CVE-2026-0002'], exploited: [] },
    { os: 'iOS', version: '26.3.1 (a)', name: 'iOS 26.3.1 (a)', date: '2026-03-17', cves: [], exploited: [], bsi: true },
  ],
  android: [
    { month: '2026-12', url: 'https://source.android.com/docs/security/bulletin/2026/2026-12-01', cves: [
      { id: 'CVE-2026-1201', spl: '2026-12-01', severity: 'Critical', component: 'System', type: 'EoP' },
      { id: 'CVE-2026-1202', spl: '2026-12-05', severity: 'High', pixel: true },
    ] },
  ],
  eol: [
    { product: 'macos', cycle: '13', label: 'macOS 13 (Ventura)', eol: true, eolDate: '2025-09-15', maintained: false },
    { product: 'android', cycle: '16', label: "Android 16 'Baklava'", eol: false, maintained: true },
  ],
};
const kev = new Set(['CVE-2026-0002', 'CVE-2026-1201']);
const noop = () => {};

describe('platform tabs (render)', () => {
  it('Apple: patch day, both exploited signals, BSI, end of support, advisory link and credits', () => {
    const html = renderToStaticMarkup(h(ApplePatchesTab, { data, kevIds: kev, onOpenCve: noop, onOpenDevices: noop }));
    expect(html).toContain('14 Dec 2026');
    expect(html).toContain('Exploited (Apple)');
    expect(html).toContain('In CISA KEV');
    expect(html).toContain('BSI (a)');
    expect(html).toContain('End of support');
    expect(html).toContain('href="https://support.apple.com/en-us/150141"');
    expect(html).toContain('SOFA (Mac Admins Open Source, Apache-2.0)');
  });

  it('Android: the short-month note, KEV-only exploitation, versions and credits', () => {
    const html = renderToStaticMarkup(h(AndroidPatchesTab, { data, kevIds: kev, onOpenCve: noop, onOpenDevices: noop }));
    expect(html).toContain('Google now lists only high-risk issues');
    expect(html).toContain('CVE-2026-1201');
    expect(html).toContain('Android 16');
    expect(html).toContain('via OSV (CC-BY 4.0)');
  });

  it('My devices renders with no saved devices', () => {
    expect(DEFAULT_SETTINGS.myDevices).toEqual([]);
    const html = renderToStaticMarkup(h(MyDevicesTab, { data, kevIds: kev, onOpenCve: noop }));
    expect(html).toContain('No saved devices');
    expect(html).toContain('endoflife.date');
  });

  it('a device result names the update and the exploited CVEs, and the Android caveat', () => {
    const apple = renderToStaticMarkup(h(DeviceResult, { platform: 'ios', label: '', version: '27.2', data, kevIds: kev, onOpenCve: noop }));
    expect(apple).toContain('1 security update');
    expect(apple).toContain('iOS 27.3 and iPadOS 27.3');
    expect(apple).toContain('CVE-2026-0001');
    const ventura = renderToStaticMarkup(h(DeviceResult, { platform: 'macos', label: '', version: '13.6', data, kevIds: kev, onOpenCve: noop }));
    expect(ventura).toContain('Update to <strong>macOS Ventura 13.7.8</strong>');
    expect(ventura).toContain('macOS 13 (Ventura) no longer gets security updates');
    const android = renderToStaticMarkup(h(DeviceResult, { platform: 'android', label: 'Pixel 9', version: '2026-11', data, kevIds: kev, onOpenCve: noop }));
    expect(android).toContain('2 CVEs fixed since');
    expect(android).toContain('can add fixes the patch level');
  });

  it('says CISA KEV is not loaded instead of showing 0 when vulns.json is not there', () => {
    const none = new Set<string>();
    const android = renderToStaticMarkup(h(DeviceResult, { platform: 'android', label: 'Pixel 9', version: '2026-11', data, kevIds: none, kevLoaded: false, onOpenCve: noop }));
    expect(android).not.toContain('0 in CISA KEV');
    expect(android).toContain('CISA KEV not loaded');
    const apple = renderToStaticMarkup(h(DeviceResult, { platform: 'ios', label: '', version: '27.2', data, kevIds: none, kevLoaded: false, onOpenCve: noop }));
    expect(apple).toContain('CISA KEV not loaded');
    const androidTab = renderToStaticMarkup(h(AndroidPatchesTab, { data, kevIds: none, kevLoaded: false, onOpenCve: noop, onOpenDevices: noop }));
    expect(androidTab).toContain('not loaded');
    const appleTab = renderToStaticMarkup(h(ApplePatchesTab, { data, kevIds: none, kevLoaded: false, onOpenCve: noop, onOpenDevices: noop }));
    expect(appleTab).toContain('not loaded');
    const devices = renderToStaticMarkup(h(MyDevicesTab, { data, kevIds: none, kevLoaded: false, onOpenCve: noop }));
    expect(devices).toContain('No saved devices');
    // Loaded: no such note
    expect(renderToStaticMarkup(h(DeviceResult, { platform: 'android', label: 'Pixel 9', version: '2026-11', data, kevIds: kev, onOpenCve: noop }))).not.toContain('not loaded');
  });
});

describe('DeviceResult without release data', () => {
  it('does not call the version unsupported when there are no releases for the OS', () => {
    const html = renderToStaticMarkup(h(DeviceResult, { platform: 'ios', label: '', version: '27.2', data: { ...data, apple: [] }, kevIds: new Set<string>(), onOpenCve: () => {} }));
    expect(html).toContain('No release data for iOS');
    expect(html).not.toContain('no longer gets security updates');
  });
});
