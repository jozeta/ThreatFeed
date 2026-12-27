import React from 'react';
import { Newspaper, CheckCircle2, RefreshCw } from 'lucide-react';
import { useFilter } from '../../context/FilterContext';
import { useFeeds } from '../../context/FeedContext';
import { useSettings } from '../../context/SettingsContext';
import { buildHash, useHashRoute } from '../../hooks/useHashRoute';
import { emptyReason, hiddenArticleCounts, HiddenCause } from './emptyReason';

interface EmptyStateProps {
  message?: string;
  subtext?: React.ReactNode;
}

const CAUSE_TEXT: Record<HiddenCause, string> = {
  read: 'read articles are hidden',
  muted: 'muted keywords',
  categories: 'categories hidden from the front page',
};

export const EmptyState: React.FC<EmptyStateProps> = ({ message, subtext }) => {
  const { filters, resetFilters, hasActiveFilters } = useFilter();
  const { articles, feeds, refreshFeeds, isRefreshing } = useFeeds();
  const { settings, updateSettings } = useSettings();

  const [route] = useHashRoute();
  // The Unread page shows only unread stories without setting the shared filter
  const isUnreadFilter = filters.readStatus === 'unread' || route.page === 'unread';

  // Only when the list is empty anyway; counts what each setting really hides, so an idle setting isn't blamed
  const hiddenBy = hiddenArticleCounts(articles, feeds, settings.mutedKeywords, settings.frontPageHiddenCategories);
  const reason = emptyReason({
    totalArticles: articles.length,
    readArticles: articles.filter((a) => a.read).length,
    hasActiveFilters,
    isUnread: isUnreadFilter,
    onFrontPage: route.page === 'newspaper' && !filters.selectedCategory,
    hideReadArticles: settings.hideReadArticles,
    mutedArticles: hiddenBy.muted,
    categoryArticles: hiddenBy.categories,
  });
  const causes = reason.kind === 'hidden' ? reason.causes : [];
  const pointsToMuteRules = causes.includes('muted') || causes.includes('categories');

  const defaultHeading =
    reason.kind === 'caught-up' ? "You're all caught up."
    : reason.kind === 'hidden' ? 'Everything here is hidden'
    : 'No security reports found';

  const defaultSubtext =
    reason.kind === 'caught-up' ? 'Check back later for new security intelligence and zero-day disclosures.'
    : reason.kind === 'filters' ? 'No articles match your active search and filter criteria. Try adjusting or clearing your filters.'
    : reason.kind === 'none-fetched' ? 'No articles have been retrieved yet. Click refresh to ingest feeds.'
    : causes.length > 0
    ? <>All {articles.length.toLocaleString()} articles are hidden by your settings: {causes.map((c) => CAUSE_TEXT[c]).join(', ')}.
        {pointsToMuteRules && <> Change them in <a href={buildHash('settings', 'mute')} className="text-theme-accent hover:underline">Settings → Mute Rules</a>.</>}</>
    : <>Your settings hide every article here. Check <a href={buildHash('settings')} className="text-theme-accent hover:underline">Settings</a>.</>;

  return (
    <div className="flex flex-col items-center justify-center text-center py-20 px-4 max-w-lg mx-auto">
      <div className="w-16 h-16 rounded-full bg-theme-surface border border-theme-border flex items-center justify-center mb-5 text-theme-accent">
        {isUnreadFilter ? (
          <CheckCircle2 className="w-8 h-8 text-emerald-500" />
        ) : (
          <Newspaper className="w-8 h-8 opacity-60" />
        )}
      </div>

      <h3 className="font-serif text-2xl font-bold text-theme-text mb-2">
        {message || defaultHeading}
      </h3>

      <p className="font-serif text-base text-theme-text-muted mb-6 leading-relaxed">
        {subtext || defaultSubtext}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {hasActiveFilters && (
          <button
            onClick={resetFilters}
            className="tap-44 px-4 py-2 rounded font-mono text-xs uppercase tracking-wider bg-theme-surface border border-theme-border hover:border-theme-accent text-theme-text transition-colors"
          >
            Clear Active Filters
          </button>
        )}

        {causes.includes('read') && (
          <button
            onClick={() => updateSettings({ hideReadArticles: false })}
            className="tap-44 px-4 py-2 rounded font-mono text-xs uppercase tracking-wider bg-theme-surface border border-theme-border hover:border-theme-accent text-theme-text transition-colors"
          >
            Show read articles
          </button>
        )}

        <button
          onClick={() => refreshFeeds()}
          disabled={isRefreshing}
          className="tap-44 px-4 py-2 rounded font-mono text-xs uppercase tracking-wider bg-theme-accent text-on-accent hover:bg-theme-accent-hover transition-colors flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          {isRefreshing ? 'Updating...' : 'Refresh Feeds'}
        </button>
      </div>
    </div>
  );
};
