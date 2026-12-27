import { describe, expect, it } from 'vitest';
import { cleanImportedSettings, normalizeImportedFeed } from './indexeddb';

describe('cleanImportedSettings', () => {
  const imported = { npmPackages: ['lodash@4.17.15', 'Lodash@^4', 7], npmOsvLookup: true };
  it('drops malformed npm entries', () => {
    expect(cleanImportedSettings(imported, undefined, false).npmPackages).toEqual(['lodash@4.17.15']);
  });
  it('cleans ecosystemPackages, and an old backup without the field imports as []', () => {
    expect(cleanImportedSettings({ ...imported, ecosystemPackages: ['pip:requests', 'lodash', 'maven:g', 3] }, undefined, false).ecosystemPackages).toEqual(['pypi:requests']);
    expect(cleanImportedSettings(imported, undefined, false).ecosystemPackages).toEqual([]);
  });
  it('cleans typosquatDismissed, and an old backup without the field imports as []', () => {
    expect(cleanImportedSettings({ ...imported, typosquatDismissed: ['pypi:reqeusts', 'pypi:reqeusts', 4, { x: 1 }] }, undefined, false).typosquatDismissed).toEqual(['pypi:reqeusts']);
    expect(cleanImportedSettings(imported, undefined, false).typosquatDismissed).toEqual([]);
  });
  it('keeps the backup\'s OSV opt-in on a restore', () => {
    expect(cleanImportedSettings(imported, { npmOsvLookup: false }, false).npmOsvLookup).toBe(true);
  });
  it('keeps this device\'s OSV setting on a synced import, even when the remote has it on', () => {
    expect(cleanImportedSettings(imported, { npmOsvLookup: false }, true).npmOsvLookup).toBe(false);
    expect(cleanImportedSettings(imported, undefined, true).npmOsvLookup).toBe(false);
    expect(cleanImportedSettings({ ...imported, npmOsvLookup: false }, { npmOsvLookup: true }, true).npmOsvLookup).toBe(true);
  });
});

describe('cleanImportedSettings: myDevices', () => {
  const device = { id: 'd1', platform: 'ios', label: 'My iPhone', version: '26.7.2' };
  it('cleans the devices of a restored backup, and a backup without them imports as []', () => {
    expect(cleanImportedSettings({ myDevices: [device, { id: 'x', platform: 'ios', label: 'y', version: 'bad' }] }, undefined, false).myDevices).toEqual([device]);
    expect(cleanImportedSettings({}, undefined, false).myDevices).toEqual([]);
  });
  it('keeps this device\'s list on a synced import', () => {
    expect(cleanImportedSettings({ myDevices: [] }, { myDevices: [device] } as never, true).myDevices).toEqual([device]);
    expect(cleanImportedSettings({ myDevices: [device] }, undefined, true).myDevices).toEqual([]);
  });
});


describe('normalizeImportedFeed', () => {
  const base = { id: 'f', name: 'F', url: 'https://x.example/rss', category: 'C' };
  it('keeps a string defaultUrl and drops any other value', () => {
    expect(normalizeImportedFeed({ ...base, defaultUrl: 'https://x.example/rss' }).defaultUrl).toBe('https://x.example/rss');
    expect('defaultUrl' in normalizeImportedFeed({ ...base, defaultUrl: { evil: 1 } })).toBe(false);
  });
  it('fills tags and enabled like older backups expect', () => {
    expect(normalizeImportedFeed(base)).toMatchObject({ tags: [], enabled: true });
    expect(normalizeImportedFeed({ ...base, enabled: false, tags: ['t'] })).toMatchObject({ tags: ['t'], enabled: false });
  });
});

describe('cleanImportedSettings: watchedCves', () => {
  it('keeps only CVE ids, upper-cased and deduplicated', () => {
    const watchedCves = ['cve-2024-1234', 'CVE-2024-1234', 'constructor', '__proto__', 7, null, 'CVE-24-1', 'CVE-2025-123456', ' CVE-2023-0001 x'];
    expect(cleanImportedSettings({ watchedCves }, undefined, false).watchedCves).toEqual(['CVE-2024-1234', 'CVE-2025-123456']);
  });
  it('gives an empty list for a missing or malformed value', () => {
    expect(cleanImportedSettings({}, undefined, false).watchedCves).toEqual([]);
    expect(cleanImportedSettings({ watchedCves: 'CVE-2024-1234' }, undefined, true).watchedCves).toEqual([]);
  });
});

describe('cleanImportedSettings: cveTriage', () => {
  const recent = new Date(Date.now() - 3_600_000).toISOString();
  const older = new Date(Date.now() - 86_400_000).toISOString();
  it('a backup merges its cleaned triage with the current map, newest per CVE', () => {
    const current = { cveTriage: { 'CVE-2026-1000': { status: 'patched', updatedAt: recent }, 'CVE-2026-1001': { status: 'patched', updatedAt: older } } } as never;
    const imported = JSON.parse(`{ "cveTriage": {
      "CVE-2026-1000": { "status": "investigating", "updatedAt": "${older}" },
      "CVE-2026-1001": { "status": "exploited", "updatedAt": "${recent}" },
      "CVE-2026-1002": { "status": "pwned", "updatedAt": "${recent}" },
      "__proto__": { "status": "patched", "updatedAt": "${recent}" }
    } }`);
    expect(cleanImportedSettings(imported, current, false).cveTriage).toEqual({
      'CVE-2026-1000': { status: 'patched', updatedAt: recent },
      'CVE-2026-1001': { status: 'exploited', updatedAt: recent },
    });
  });
  it('an old backup or synced data without cveTriage keeps the current map', () => {
    const current = { cveTriage: { 'CVE-2026-1000': { status: 'patched', updatedAt: recent } } } as never;
    expect(cleanImportedSettings({}, current, false).cveTriage).toEqual({ 'CVE-2026-1000': { status: 'patched', updatedAt: recent } });
    expect(cleanImportedSettings({ cveTriage: 'garbage' }, current, true).cveTriage).toEqual({ 'CVE-2026-1000': { status: 'patched', updatedAt: recent } });
    expect(cleanImportedSettings({}, undefined, false).cveTriage).toEqual({});
  });
});
