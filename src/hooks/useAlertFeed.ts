import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFeeds } from '../context/FeedContext';
import { useSettings } from '../context/SettingsContext';
import { AlertMatch, AlertStore, feedMatches, isNew, victimsForAlerts } from '../services/intelligence/alertEngine';
import { ALERT_STORE_EVENT, loadAlertStore, saveAlertSeen } from '../services/intelligence/alertStore';
import { AlertRuleKind } from '../types';
import { useExploitDb } from './useCveSignals';

/** One My Feed row: an item and every rule that matched it */
export interface AlertRow {
  kind: AlertRuleKind;
  ref: string; // article id or CVE
  matches: AlertMatch[]; // newest first; several for an item matched by more than one rule or a CVE with several watched events
  isNew: boolean;
  firstMatchedAt: string;
}

export interface AlertFeed {
  news: AlertRow[];
  vulns: AlertRow[];
  ransomware: AlertRow[];
  newCount: { news: number; vulns: number; ransomware: number };
  markSeen(kind: AlertRuleKind): Promise<void>;
}

/** Groups by kind + ref so an item matched by several rules appears once; newest first */
export function groupMatches(matches: AlertMatch[], store: AlertStore): { news: AlertRow[]; vulns: AlertRow[]; ransomware: AlertRow[] } {
  const rows = new Map<string, AlertRow>();
  for (const m of matches) {
    const key = `${m.kind}\n${m.ref}`;
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { kind: m.kind, ref: m.ref, matches: [], isNew: false, firstMatchedAt: m.firstMatchedAt }));
    row.matches.push(m);
    row.isNew ||= isNew(m, store);
    if (m.firstMatchedAt > row.firstMatchedAt) row.firstMatchedAt = m.firstMatchedAt;
  }
  const all = [...rows.values()];
  for (const row of all) row.matches.sort((a, b) => b.firstMatchedAt.localeCompare(a.firstMatchedAt));
  all.sort((a, b) => b.firstMatchedAt.localeCompare(a.firstMatchedAt));
  return { news: all.filter(r => r.kind === 'news'), vulns: all.filter(r => r.kind === 'vulns'), ransomware: all.filter(r => r.kind === 'ransomware') };
}

/** What the alert rules have matched, for My Feed and the nav badge; reloads whenever the alert store changes */
export function useAlertFeed(): AlertFeed {
  // The package files are only read here, never loaded: with them in (AlertMonitor loads them for the packages rule) package rows get their summaries
  const { feeds, articles, vulns, cveIntel, npmAdvisories, npmMalware, ecosystemAdvisories, incidents, snapshotGeneratedAt } = useFeeds();
  const { settings } = useSettings();
  const [store, setStore] = useState<AlertStore | null>(null);
  const exploitDb = useExploitDb(!!vulns, snapshotGeneratedAt ?? undefined);

  useEffect(() => {
    let cancelled = false;
    const load = () => { void loadAlertStore().then(s => { if (!cancelled) setStore(s); }); };
    load();
    window.addEventListener(ALERT_STORE_EVENT, load);
    return () => { cancelled = true; window.removeEventListener(ALERT_STORE_EVENT, load); };
  }, []);

  const grouped = useMemo(() => {
    if (!store) return { news: [], vulns: [], ransomware: [] };
    const categories = new Map(feeds.map(f => [f.id, f.category]));
    const matches = feedMatches({
      rules: settings.alertRules,
      settings,
      articles,
      vulns,
      cveIntel,
      victims: victimsForAlerts(incidents),
      exploitDb,
      feedCategory: id => categories.get(id),
      npm: { packages: settings.npmPackages, advisories: npmAdvisories, malware: npmMalware, ecosystemPackages: settings.ecosystemPackages, ecosystems: ecosystemAdvisories },
    }, store);
    return groupMatches(matches, store);
  }, [store, feeds, articles, vulns, cveIntel, exploitDb, incidents, npmAdvisories, npmMalware, ecosystemAdvisories, settings]);

  const markSeen = useCallback(async (kind: AlertRuleKind) => {
    await saveAlertSeen(kind, new Date().toISOString());
  }, []);

  return {
    ...grouped,
    newCount: {
      news: grouped.news.filter(r => r.isNew).length,
      vulns: grouped.vulns.filter(r => r.isNew).length,
      ransomware: grouped.ransomware.filter(r => r.isNew).length,
    },
    markSeen,
  };
}
