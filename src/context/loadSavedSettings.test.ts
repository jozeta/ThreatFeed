import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSavedSettings } from './SettingsContext';
import { DEFAULT_SHOWN_VENDORS } from '../services/intelligence/vendorFilter';
import { SETTINGS_DEFAULTS_VERSION } from '../services/settingsMigrations';
import type { UserSettings } from '../types';

const save = (over: Record<string, unknown>) => ({ ...DEFAULT_SETTINGS, defaultsVersion: SETTINGS_DEFAULTS_VERSION, ...over }) as unknown as UserSettings;

describe('loadSavedSettings', () => {
  it('a current save with the TV and layout fields missing gets the new defaults', () => {
    const saved = save({});
    for (const k of ['clusteringEnabled', 'sectionsEnabled', 'tvTileSize', 'tvAnimationSpeed', 'tvIntervalSeconds']) delete (saved as unknown as Record<string, unknown>)[k];
    expect(loadSavedSettings(saved)).toMatchObject({
      clusteringEnabled: false, sectionsEnabled: false, tvTileSize: 'xsmall', tvAnimationSpeed: 'slow', tvIntervalSeconds: 30,
    });
  });

  it('a pre-migration save with nothing hidden gets the curated vendors', () => {
    const saved = save({ defaultsVersion: undefined });
    delete (saved as unknown as Record<string, unknown>).shownVulnVendors;
    expect(loadSavedSettings(saved).shownVulnVendors).toEqual(DEFAULT_SHOWN_VENDORS);
  });

  it('a pre-migration save with hidden vendors stays in legacy mode', () => {
    const out = loadSavedSettings(save({ defaultsVersion: undefined, hiddenVulnVendors: ['Acme'], shownVulnVendors: undefined }));
    expect(out.shownVulnVendors).toBeNull();
    expect(out.hiddenVulnVendors).toEqual(['Acme']);
  });

  it('a current save keeps its own allow-list and drops a garbage one', () => {
    expect(loadSavedSettings(save({ shownVulnVendors: ['Acme', 5] })).shownVulnVendors).toEqual(['Acme']);
    expect(loadSavedSettings(save({ shownVulnVendors: 'x' })).shownVulnVendors).toBeNull();
  });

  it('noRemoteImages defaults to off, keeps a saved true and drops garbage', () => {
    const saved = save({});
    delete (saved as unknown as Record<string, unknown>).noRemoteImages;
    expect(loadSavedSettings(saved).noRemoteImages).toBe(false);
    expect(loadSavedSettings(save({ noRemoteImages: true })).noRemoteImages).toBe(true);
    expect(loadSavedSettings(save({ noRemoteImages: 'yes' })).noRemoteImages).toBe(false);
  });
});

describe('loadSavedSettings: myDevices', () => {
  it('defaults to none, and cleans a saved list', () => {
    const saved = save({});
    delete (saved as unknown as Record<string, unknown>).myDevices;
    expect(loadSavedSettings(saved).myDevices).toEqual([]);
    expect(loadSavedSettings(save({ myDevices: [{ id: 'a', platform: 'android', label: 'Pixel 9', version: '2026-11' }, 'junk'] })).myDevices)
      .toEqual([{ id: 'a', platform: 'android', label: 'Pixel 9', version: '2026-11-01' }]);
  });

  it('keeps only valid CVE IDs in watchedCves, upper-cased and once each', () => {
    const out = loadSavedSettings(save({ watchedCves: ['constructor', '__proto__', 'cve-2026-1234', 'CVE-2026-1234', 'CVE-2025-48651', 'CVE-26-1', 42, null] }));
    expect(out.watchedCves).toEqual(['CVE-2026-1234', 'CVE-2025-48651']);
    expect(loadSavedSettings(save({ watchedCves: 'CVE-2026-1234' })).watchedCves).toEqual([]);
  });
});

describe('loadSavedSettings: cveTriage', () => {
  it('a garbage cveTriage loads as {}, a missing one too', () => {
    expect(loadSavedSettings(save({ cveTriage: 'garbage' })).cveTriage).toEqual({});
    const saved = save({});
    delete (saved as unknown as Record<string, unknown>).cveTriage;
    expect(loadSavedSettings(saved).cveTriage).toEqual({});
  });
  it('keeps valid entries and drops invalid ones', () => {
    const at = new Date(Date.now() - 3_600_000).toISOString();
    expect(loadSavedSettings(save({ cveTriage: { 'cve-2026-1000': { status: 'patched', updatedAt: at }, X: { status: 'patched', updatedAt: at } } })).cveTriage)
      .toEqual({ 'CVE-2026-1000': { status: 'patched', updatedAt: at } });
  });
});
