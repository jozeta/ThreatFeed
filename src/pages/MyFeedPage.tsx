import React, { useCallback, useMemo } from 'react';
import { Article, LeakSiteVictim, VulnData, OpenArticle } from '../types';
import { useFeeds } from '../context/FeedContext';
import { useSettings } from '../context/SettingsContext';
import { useFilter } from '../context/FilterContext';
import { useSavedSearches } from '../hooks/useSavedSearchSeen';
import { badgeCount } from '../services/savedSearchCounts';
import { useTabInk } from '../hooks/useTabInk';
import { useVulns } from '../hooks/useVulns';
import { AlertRow, useAlertFeed } from '../hooks/useAlertFeed';
import { buildHash, openPanel, useHashParam, useHashRoute } from '../hooks/useHashRoute';
import { usePagedCount } from '../hooks/usePagedCount';
import { ListArticle } from '../components/ArticleCard/ListArticle';
import { ArticleActions } from '../components/Common/ArticleActions';
import { SeverityBadge } from '../components/Common/ThreatBadges';
import { NewspaperView } from '../components/Newspaper/NewspaperView';
import { ListThumbnailView } from '../components/Layouts/ListThumbnailView';
import { EmptyState } from '../components/Common/EmptyState';
import { EntityLink, EntityText } from '../components/EntityText';
import { LoadMoreButton } from '../components/Common/LoadMoreButton';
import { ExploitBadges } from './vulns/shared';
import { ScoredPill } from './vulns/signals';
import { formatRelativeTime } from '../utils/date';
import { countryName, groupDisplayName } from '../utils/countries';
import { Inbox, CheckCheck, SlidersHorizontal, Newspaper, ShieldAlert, Skull } from 'lucide-react';

const SUBS = ['news', 'vulns', 'ransomware'] as const;
type Sub = (typeof SUBS)[number];

const PAGE_SIZE = 50;
const isCve = (ref: string) => /^CVE-\d{4}-\d{4,}$/i.test(ref); // the other Vulns refs are npm advisory ids

const NewTag: React.FC = () => (
  <span className="badge-pop px-1.5 py-0.5 rounded bg-theme-accent text-on-accent text-[10px] font-mono font-bold uppercase tracking-wider flex-shrink-0">New</span>
);

/** Names of the rules behind a row, as small labels */
const RuleLabels: React.FC<{ row: AlertRow }> = ({ row }) => (
  <span className="flex flex-wrap gap-1">
    {[...new Set(row.matches.map((m) => m.ruleName))].map((name) => (
      <span key={name} className="px-1.5 py-0.5 rounded bg-theme-surface border border-theme-border text-[10px] font-mono text-theme-text-muted">{name}</span>
    ))}
  </span>
);

/** What the app knows about a CVE for the row: vendor/product, score and KEV status */
function cveFacts(cve: string, vulns: VulnData | null) {
  const kev = vulns?.kev.find((k) => k.cve === cve);
  const record = vulns?.notable.find((r) => r.id === cve) ?? vulns?.watchable?.find((r) => r.id === cve);
  const score = kev?.cvss ?? record?.score;
  return {
    inKev: Boolean(kev),
    vendor: kev?.vendor,
    product: kev?.product,
    score,
    severity: record?.severity,
    // Who scored it follows whichever record the score came from
    scoreSource: kev?.cvss !== undefined ? kev.scoreSource : record?.scoreSource,
    nvdStatus: kev?.cvss !== undefined ? kev.nvdStatus : record?.nvdStatus ?? kev?.nvdStatus,
    exploit: vulns?.exploits?.[cve],
  };
}

/** A CVE or npm alert; the row opens it on click, and the id is a button for the keyboard */
export const VulnRow: React.FC<{ row: AlertRow; vulns: VulnData | null; onOpen: () => void }> = ({ row, vulns, onOpen }) => {
  const facts: Partial<ReturnType<typeof cveFacts>> = isCve(row.ref) ? cveFacts(row.ref, vulns) : {}; // npm alerts are keyed by advisory id
  // Watched events and npm alerts (`id|package`) carry what happened in their title; a plain CVE match just repeats vendor and product
  const events = row.matches.filter((m) => m.itemId.includes('#') || m.itemId.includes('|'));
  return (
    <article
      onClick={onOpen}
      className="cursor-pointer flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-4 py-3 border-b border-theme-border/60 hover:bg-theme-surface/80 transition-colors"
    >
      <div className="flex items-center gap-2 flex-wrap sm:w-64 flex-shrink-0">
        {row.isNew && <NewTag />}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen(); }}
          className="font-mono font-bold text-sm text-theme-accent hover:underline min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 text-left"
        >
          {row.ref}
        </button>
        {facts.inKev && <span className="px-1 rounded bg-rose-600 text-white text-[9px] font-bold uppercase">KEV</span>}
        <ExploitBadges info={facts.exploit} />
      </div>
      <div className="min-w-0 flex-grow space-y-1">
        <div className="font-serif text-sm text-theme-text">
          {events.length > 0
            ? events.map((m) => <p key={m.itemId}><EntityText text={m.title} /></p>)
            : <p className="truncate">{facts.vendor ? <><EntityLink entity={{ kind: 'vendor', id: facts.vendor }}>{facts.vendor}</EntityLink> {facts.product}</> : <EntityText text={row.matches[0].title} />}</p>}
        </div>
        <RuleLabels row={row} />
      </div>
      <div className="flex items-center gap-3 flex-shrink-0 font-mono text-xs text-theme-text-muted">
        {facts.score !== undefined && <ScoredPill score={facts.score} severity={facts.severity} scoreSource={facts.scoreSource} nvdStatus={facts.nvdStatus} />}
        <time>{formatRelativeTime(row.firstMatchedAt)}</time>
      </div>
    </article>
  );
};

/** A leak-site victim a Ransomware rule matched; opens it highlighted on the Ransomware page */
const VictimRow: React.FC<{ row: AlertRow; victim?: LeakSiteVictim }> = ({ row, victim }) => {
  const href = victim
    ? buildHash('ransomware', '', new URLSearchParams({ victim: victim.id, group: victim.group.toLowerCase() }))
    : buildHash('ransomware');
  return (
    <a
      href={href}
      className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-4 py-3 min-h-[44px] border-b border-theme-border/60 hover:bg-theme-surface/80 transition-colors"
    >
      <div className="flex items-center gap-2 flex-wrap min-w-0 flex-grow">
        {row.isNew && <NewTag />}
        <span className="font-serif font-bold text-sm text-theme-text break-words">{victim?.victim ?? row.matches[0].title}</span>
        {victim && (
          <span className="font-mono text-[11px] text-theme-text-muted">
            {[groupDisplayName(victim.group), victim.country ? countryName(victim.country) : 'country unknown', victim.sector || 'sector unknown'].join(' · ')}
          </span>
        )}
        <RuleLabels row={row} />
      </div>
      <time className="flex-shrink-0 font-mono text-xs text-theme-text-muted">{formatRelativeTime(victim?.discoveredAt ?? row.firstMatchedAt)}</time>
    </a>
  );
};

/** A saved search's match: the whole title, on a line of its own until there is room beside the source and actions */
const SavedMatch: React.FC<{ article: Article; onOpen: () => void }> = ({ article, onOpen }) => (
  <article
    onClick={onOpen}
    className={`lift-flat group cursor-pointer flex flex-col lg:flex-row lg:items-center gap-1 lg:gap-3 px-4 py-3 border-b border-theme-border hover:bg-theme-surface/80 ${article.read ? 'opacity-80' : 'font-medium'}`}
  >
    <h3 className="min-w-0 lg:flex-grow break-words font-serif text-sm sm:text-base text-theme-text group-hover:text-theme-accent transition-colors">{article.title}</h3>
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-1 sm:gap-3 lg:flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0 font-mono text-xs text-theme-text-muted">
        {!article.read && <span className="w-2 h-2 rounded-full bg-theme-accent flex-shrink-0" />}
        <time className="flex-shrink-0">{formatRelativeTime(article.publishedAt)}</time>
        <SeverityBadge severity={article.severity} score={article.severityScore} />
        <span className="truncate">{article.sourceName}</span>
      </div>
      <div className="flex-shrink-0 ml-auto">
        <ArticleActions article={article} compact onOpenReader={onOpen} />
      </div>
    </div>
  </article>
);

/** Each saved search with what is new in it and its newest matches; nothing without saved searches */
export const SavedSearchSection: React.FC<{ onOpenArticle: OpenArticle }> = ({ onOpenArticle }) => {
  const { settings } = useSettings();
  const { updateFilter } = useFilter();
  const [, navigate] = useHashRoute();
  const { results, markSeen } = useSavedSearches();
  if (settings.savedSearches.length === 0) return null;

  // As a search from the Briefing does: the front page, most relevant first
  const openSearch = (q: string) => {
    markSeen(q);
    updateFilter('searchQuery', q);
    updateFilter('sortBy', 'relevance');
    navigate('newspaper');
  };

  return (
    <section aria-labelledby="saved-searches-heading" className="mt-6">
      <h2 id="saved-searches-heading" className="font-mono text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-2">Saved searches</h2>
      <div className="rounded-lg border border-theme-border bg-theme-card overflow-hidden">
        {settings.savedSearches.map((q) => {
          const newest = results[q]?.newest;
          const badge = badgeCount(results[q]?.newCount ?? 0);
          return (
            <div key={q}>
              <div className="flex items-center gap-2 px-4 py-2 border-b border-theme-border bg-theme-surface/50">
                <button type="button" onClick={() => openSearch(q)} className="tap-44 font-mono text-sm font-bold text-theme-accent hover:underline text-left break-all">
                  {q}
                </button>
                {badge && <span className="px-1.5 rounded-full bg-theme-accent text-on-accent text-[10px] font-mono font-bold whitespace-nowrap">{badge} new</span>}
              </div>
              {newest?.map((article) => <SavedMatch key={article.id} article={article} onOpen={() => onOpenArticle(article, newest)} />)}
              {newest?.length === 0 && <p className="px-4 py-2 border-b border-theme-border font-serif text-sm text-theme-text-muted">No matches yet</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const MyFeedPage: React.FC<{ onOpenArticle: OpenArticle }> = ({ onOpenArticle }) => {
  const { articles, incidents } = useFeeds();
  const victimById = useMemo(() => new Map((incidents?.victims ?? []).map((v) => [v.id, v])), [incidents]);
  const vulns = useVulns();
  const { settings } = useSettings();
  const feed = useAlertFeed();

  // Sub-tab, rule filter and open CVE live in the URL (#/feed/vulns?rule=…&cve=…)
  const [route, navigate] = useHashRoute();
  const sub: Sub = (SUBS as readonly string[]).includes(route.sub) ? (route.sub as Sub) : 'news';
  const ink = useTabInk(sub);
  const [ruleParam, setRuleParam] = useHashParam('rule');
  // The CVE panel itself is the app's, over any page
  const openCve = (cve: string) => openPanel('cve', cve);

  const articleById = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);

  // Articles that have aged out of the store can no longer be opened, so their rows are dropped
  const allRows = sub === 'news' ? feed.news.filter((r) => articleById.has(r.ref)) : sub === 'ransomware' ? feed.ransomware : feed.vulns;
  const chips = useMemo(() => {
    const byId = new Map<string, string>();
    for (const row of allRows) for (const m of row.matches) byId.set(m.ruleId, m.ruleName);
    return [...byId];
  }, [allRows]);
  const rows = ruleParam ? allRows.filter((r) => r.matches.some((m) => m.ruleId === ruleParam)) : allRows;
  const { visibleCount, hasMore, remaining, showMore } = usePagedCount(rows.length, PAGE_SIZE);
  // News follows the header's layout buttons; the compact list keeps the per-row NEW tags and rule names
  const newsLayout = sub === 'news' && rows.length > 0 ? settings.layout : 'list';
  const layoutArticles = useMemo(
    () => (newsLayout === 'list' ? [] : rows.map((r) => articleById.get(r.ref)!)),
    [newsLayout, rows, articleById]
  );
  // The reader's Next/Prev walk the stories as shown here
  const openFromLayout = useCallback((article: Article) => onOpenArticle(article, layoutArticles), [onOpenArticle, layoutArticles]);
  const listedArticles = rows.slice(0, visibleCount).flatMap((r) => (r.kind === 'news' ? [articleById.get(r.ref)!] : []));

  const subTabs: { id: Sub; label: string; icon: React.ReactNode }[] = [
    { id: 'news', label: 'News', icon: <Newspaper className="w-4 h-4" /> },
    { id: 'vulns', label: 'Vulns', icon: <ShieldAlert className="w-4 h-4" /> },
    { id: 'ransomware', label: 'Ransomware', icon: <Skull className="w-4 h-4" /> },
  ];
  const chipClass = (active: boolean) =>
    `press tap-44 px-2.5 py-1 rounded-lg text-xs font-mono transition-all flex-shrink-0 ${
      active ? 'bg-theme-accent text-on-accent font-bold shadow-sm' : 'bg-theme-surface text-theme-text-muted hover:text-theme-text border border-theme-border'
    }`;

  return (
    <div className="main-content-container mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-theme-border">
        <div>
          <h1 className="font-serif text-3xl font-extrabold text-theme-text flex items-center gap-2.5">
            <Inbox className="w-6 h-6 text-theme-accent" />
            <span>My Feed</span>
          </h1>
          <p className="font-serif text-sm text-theme-text-muted mt-1">Everything your alert rules have matched, newest first.</p>
        </div>
        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            onClick={() => void feed.markSeen(sub)}
            disabled={feed.newCount[sub] === 0}
            className="tap-44 gap-1 px-3 py-2 rounded bg-theme-card border border-theme-border text-theme-text hover:border-theme-accent disabled:opacity-50 disabled:hover:border-theme-border transition-colors font-mono text-xs flex items-center gap-1.5"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all seen</span>
          </button>
          <a
            href={buildHash('settings', 'alert-rules')}
            className="tap-44 gap-1 px-3 py-2 rounded bg-theme-card border border-theme-border text-theme-text hover:border-theme-accent transition-colors font-mono text-xs flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Manage rules</span>
          </a>
        </div>
      </div>

      <SavedSearchSection onOpenArticle={onOpenArticle} />

      <div className="flex gap-1 mt-6 mb-4 border-b border-theme-border flex-wrap relative" role="tablist" ref={ink.listRef}>
        {subTabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={sub === t.id}
            onClick={() => navigate('feed', t.id)}
            className={`min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 flex items-center gap-1.5 px-3 py-2 -mb-px border-b-2 border-transparent text-xs font-mono font-bold uppercase tracking-wider whitespace-nowrap transition-colors press ${
              sub === t.id ? 'text-theme-text' : 'text-theme-text-muted hover:text-theme-text'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {feed.newCount[t.id] > 0 && <span key={feed.newCount[t.id]} className="badge-pop px-1.5 rounded-full bg-theme-accent text-on-accent text-[10px]">{feed.newCount[t.id]} new</span>}
          </button>
        ))}
        <span ref={ink.inkRef} className="tab-ink" aria-hidden="true" />
      </div>

      {chips.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <button onClick={() => setRuleParam('')} className={chipClass(!ruleParam)}>All</button>
          {chips.map(([id, name]) => (
            <button key={id} onClick={() => setRuleParam(id)} className={chipClass(ruleParam === id)}>{name}</button>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message="Nothing here yet"
          subtext={<>Turn on a rule in <a href={buildHash('settings', 'alert-rules')} className="text-theme-accent hover:underline tap-44-inline">Settings → Alert Rules</a>. Matches show up here.</>}
        />
      ) : newsLayout !== 'list' ? (
        // The layout views bring their own page padding; cancel ours so the widths line up
        <div className="-mx-4 sm:-mx-6 lg:-mx-8">
          {newsLayout === 'newspaper'
            ? <NewspaperView articles={layoutArticles} isLoading={false} onOpenArticle={openFromLayout} chronological />
            : <ListThumbnailView articles={layoutArticles} isLoading={false} onOpenArticle={openFromLayout} />}
        </div>
      ) : (
        <div className="rounded-lg border border-theme-border bg-theme-card overflow-hidden">
          {rows.slice(0, visibleCount).map((row) => {
            if (row.kind === 'ransomware') return <VictimRow key={row.ref} row={row} victim={victimById.get(row.ref)} />;
            if (row.kind === 'vulns') return <VulnRow key={row.ref} row={row} vulns={vulns} onOpen={() => (isCve(row.ref) ? openCve(row.ref) : openPanel('advisory', row.ref))} />;
            const article = articleById.get(row.ref)!;
            return (
              <div key={row.ref}>
                <ListArticle article={article} onOpen={() => onOpenArticle(article, listedArticles)} />
                <div className="flex items-center gap-2 px-4 pb-2 -mt-1 border-b border-theme-border/60">
                  {row.isNew && <NewTag />}
                  <RuleLabels row={row} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {hasMore && newsLayout === 'list' && <LoadMoreButton remaining={remaining} onClick={showMore} />}

    </div>
  );
};
