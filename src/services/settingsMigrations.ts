import type { UserSettings } from '../types';
import { migrateVendorFilter } from './intelligence/vendorFilter';
import { DEFAULT_WATCHLIST_KEYWORDS, WATCHLIST_V2_DEFAULTS } from './intelligence/watchlist';

/**
 * Version of the "changed defaults" migrations below. Bump it when adding a step. A step moves only settings that
 * are still exactly at the old default; anything the user changed is kept.
 */
export const SETTINGS_DEFAULTS_VERSION = 4;

/**
 * Categories turned off in "Categories in use" on new installs (everything that isn't security news); spelled as the
 * `category` values in public/data/feeds.json
 */
export const DEFAULT_DISABLED_CATEGORIES = [
  'General Tech', 'Consumer Tech', 'Tech Guides & How-To', 'Platform Ecosystems', 'Gadgets', 'Swedish (Feber)', 'Swedish Tech',
  'Privacy & Policy',
];

/** The version-3 default of the list above; step 4 only moves a list that still equals it */
const DISABLED_CATEGORIES_V3 = [
  'General Tech', 'Consumer Tech', 'Tech Guides & How-To', 'Platform Ecosystems', 'Gadgets', 'Swedish (Feber)', 'Swedish Tech',
];

/** The version-2 default of the list above; step 3 only moves a list that still equals it */
const DISABLED_CATEGORIES_V2 = ['Swedish (Feber)', 'Tech Guides & How-To'];

/** The version-1 default of the list above; step 2 only moves a list that still equals it */
const DISABLED_CATEGORIES_V1 = ['Consumer Tech', 'Swedish (Feber)', 'Tech Guides & How-To'];

/** Categories left off the newspaper front page on new installs (still readable in their own tab) */
export const DEFAULT_FRONT_PAGE_HIDDEN = ['Gadgets', 'Consumer Tech', 'Swedish Tech'];

type Step = (s: UserSettings) => UserSettings;

/** Case-insensitive, order-free list comparison */
function sameTerms(a: readonly string[], b: readonly string[]): boolean {
  const norm = (list: readonly string[]) => new Set(list.map(t => t.trim().toLowerCase()));
  const x = norm(a);
  const y = norm(b);
  return x.size === y.size && [...x].every(t => y.has(t));
}

/** Built-in rules that used to start enabled and now start disabled so My Feed is empty by default */
const STARTS_DISABLED = ['watchlist', 'stack-news', 'stack-vulns', 'watched-cves'];

/** Version 1: vendor filter becomes the curated allow-list unless vendors were hidden; TV 60 s / Medium / Fast -> 30 s / X-Small / Slow; sections and clustering off; untouched built-ins off; watchlist trimmed; no categories turned off -> Consumer Tech, Swedish and Tech Guides off */
const toVersion1: Step = (s) => ({
  ...s,
  tvIntervalSeconds: s.tvIntervalSeconds === 60 ? 30 : s.tvIntervalSeconds,
  tvTileSize: s.tvTileSize === 'medium' ? 'xsmall' : s.tvTileSize,
  tvAnimationSpeed: s.tvAnimationSpeed === 'fast' ? 'slow' : s.tvAnimationSpeed,
  sectionsEnabled: s.sectionsEnabled === true ? false : s.sectionsEnabled,
  clusteringEnabled: s.clusteringEnabled === true ? false : s.clusteringEnabled,
  // "Untouched" = never saved from the editor (toggling in the list leaves updatedAt alone, but every built-in started
  // enabled, so a toggled one is already off). A rule with notifications on was chosen by the user (they start off), so it stays.
  alertRules: s.alertRules.map(r =>
    r.builtIn && STARTS_DISABLED.includes(r.builtIn) && r.updatedAt === r.createdAt && !r.notify ? { ...r, enabled: false } : r
  ),
  watchlistKeywords: sameTerms(s.watchlistKeywords, WATCHLIST_V2_DEFAULTS) ? [...DEFAULT_WATCHLIST_KEYWORDS] : s.watchlistKeywords,
  disabledCategories: s.disabledCategories.length === 0 ? [...DEFAULT_DISABLED_CATEGORIES] : s.disabledCategories,
  ...migrateVendorFilter(s),
});

/** Version 2: Consumer Tech is no longer turned off (gadget news is kept off the front page instead); front page hides Gadgets, Consumer Tech and Swedish Tech unless the user already chose */
const toVersion2: Step = (s) => ({
  ...s,
  disabledCategories: sameTerms(s.disabledCategories, DISABLED_CATEGORIES_V1)
    ? [...DISABLED_CATEGORIES_V2]
    : s.disabledCategories,
  frontPageHiddenCategories: !Array.isArray(s.frontPageHiddenCategories) || s.frontPageHiddenCategories.length === 0
    ? [...DEFAULT_FRONT_PAGE_HIDDEN]
    : s.frontPageHiddenCategories,
});

/** Version 3: only security categories stay on; the non-security ones are turned off unless the user changed the list */
const toVersion3: Step = (s) => ({
  ...s,
  disabledCategories: sameTerms(s.disabledCategories, DISABLED_CATEGORIES_V2)
    ? [...DISABLED_CATEGORIES_V3]
    : s.disabledCategories,
});

/** Version 4: Privacy & Policy is turned off too, unless the user changed the list */
const toVersion4: Step = (s) => ({
  ...s,
  disabledCategories: sameTerms(s.disabledCategories, DISABLED_CATEGORIES_V3)
    ? [...DEFAULT_DISABLED_CATEGORIES]
    : s.disabledCategories,
});

/** Steps in order; step N runs when the saved version is below N. Add the next one here and bump SETTINGS_DEFAULTS_VERSION. */
const STEPS: Step[] = [toVersion1, toVersion2, toVersion3, toVersion4];

/**
 * Brings settings saved at `savedVersion` (0 when unknown: old installs, backups without the field) up to the current
 * defaults. Pure: returns the same object when there is nothing to do.
 */
export function migrateDefaults(saved: UserSettings, savedVersion: number): UserSettings {
  if (savedVersion >= SETTINGS_DEFAULTS_VERSION) return saved;
  const from = Number.isFinite(savedVersion) ? Math.max(0, Math.floor(savedVersion)) : 0;
  const migrated = STEPS.slice(from).reduce((s, step) => step(s), saved);
  return { ...migrated, defaultsVersion: SETTINGS_DEFAULTS_VERSION };
}
