import React from 'react';
import { useFilter } from '../../context/FilterContext';
import { useFeeds } from '../../context/FeedContext';
import { useSettings } from '../../context/SettingsContext';
import { X, Filter, Calendar, ArrowUpDown, Target, ShieldAlert } from 'lucide-react';
import { ThreatSeverity } from '../../types';
import { ViewControls } from '../Header/ViewControls';
import { NewSinceVisit } from '../Header/NewSinceVisit';
import { setMobileSlot } from './mobileSlot';
import { useSavedSearches } from '../../hooks/useSavedSearchSeen';
import { badgeCount } from '../../services/savedSearchCounts';

const POPULAR_TAGS = [
  'Ransomware',
  'Zero-Day',
  'CVE',
  'Exploit',
  'APT',
  'Malware',
  'Reverse Engineering',
  'Cloud Security',
  'Application Security',
  'Detection Engineering',
  'Incident Response',
];

interface FilterBarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({ isOpen, onClose }) => {
  const { filters, updateFilter, resetFilters, hasActiveFilters } = useFilter();
  const { feeds } = useFeeds();
  const { settings, updateSettings } = useSettings();
  const saved = useSavedSearches(isOpen); // the chips only show in the open panel

  if (!isOpen && !hasActiveFilters) {
    return null;
  }

  return (
    <div className="border-b border-theme-border/60 bg-theme-surface/50">
      {/* Expanded Filter Panel */}
      {isOpen && (
        <div className="main-content-container mx-auto px-4 sm:px-6 lg:px-8 py-4 border-b border-theme-border/60 bg-theme-card/60 animate-fadeIn relative">
          {settings.savedSearches.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3 pr-8 max-sm:pr-12 [@media(pointer:coarse)]:pr-12 text-xs font-mono">
              <span className="uppercase tracking-wider text-theme-text-muted mr-1">Saved searches:</span>
              {settings.savedSearches.map((q) => {
                const badge = badgeCount(saved.results[q]?.newCount ?? 0);
                return (
                  <span key={q} className="inline-flex items-center rounded border border-theme-border bg-theme-surface overflow-hidden">
                    <button
                      onClick={() => { updateFilter('searchQuery', q); updateFilter('sortBy', 'relevance'); saved.markSeen(q); }}
                      aria-label={badge ? `${q}, ${badge} new` : undefined}
                      className={`tap-44 px-2 py-0.5 hover:text-theme-accent ${filters.searchQuery === q ? 'text-theme-accent font-bold' : 'text-theme-text'}`}
                    >
                      {badge ? `${q} · ${badge}` : q}
                    </button>
                    <button
                      onClick={() => updateSettings({ savedSearches: settings.savedSearches.filter((s) => s !== q) })}
                      title={`Remove saved search "${q}"`}
                      className="tap-44 px-1 py-0.5 text-theme-text-muted hover:text-rose-500 border-l border-theme-border"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
          <button
            onClick={onClose}
            className="tap-44 absolute top-4 right-4 text-theme-text-muted hover:text-theme-text p-1"
            title="Close filter panel"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center justify-between mb-4 pb-2 border-b border-theme-border/60 pr-8 max-sm:pr-12 [@media(pointer:coarse)]:pr-12">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-theme-accent" />
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-theme-text">
                FILTER INTELLIGENCE DISPATCHES
              </h3>
            </div>
            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="tap-44 text-xs font-mono text-rose-500 hover:underline flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset All Filters</span>
              </button>
            )}
          </div>

          {/* Phones only: the controls the page and header give up there (same components and handlers) */}
          <div className="sm:hidden mb-4 pb-4 border-b border-theme-border/60 space-y-3">
            <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted block">View</span>
            <ViewControls className="flex flex-wrap" labelled />
            <NewSinceVisit className="flex flex-wrap items-center gap-2 text-xs font-mono text-theme-text-muted" buttonClassName="px-2.5 py-1.5 rounded-md border border-theme-border bg-theme-card hover:text-theme-text" />
            <div ref={setMobileSlot} className="flex flex-wrap items-center gap-2 text-xs font-mono empty:hidden" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
            {/* 1. Threat Severity Threshold */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-theme-text-muted mb-2 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                <span>Min Severity</span>
              </label>
              <select
                value={filters.severityFilter || 'all'}
                onChange={(e) => updateFilter('severityFilter', e.target.value as ThreatSeverity | 'all')}
                className="min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 w-full bg-theme-surface border border-theme-border rounded px-3 py-2 text-xs font-mono text-theme-text focus:outline-none focus:border-theme-accent"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical Threats Only</option>
                <option value="high">High & Critical</option>
                <option value="medium">Medium, High & Critical</option>
                <option value="low">Low, Medium, High & Critical</option>
              </select>
            </div>

            {/* 2. Source Filter */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-theme-text-muted mb-2">
                Intelligence Source
              </label>
              <select
                value={filters.selectedSourceId || ''}
                onChange={(e) => updateFilter('selectedSourceId', e.target.value || null)}
                className="min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 w-full bg-theme-surface border border-theme-border rounded px-3 py-2 text-xs font-mono text-theme-text focus:outline-none focus:border-theme-accent"
              >
                <option value="">All Sources ({feeds.length})</option>
                {feeds.map((feed) => (
                  <option key={feed.id} value={feed.id}>
                    {feed.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Read Status */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-theme-text-muted mb-2">
                Reading Status
              </label>
              <div className="grid grid-cols-3 gap-1 bg-theme-surface p-1 rounded border border-theme-border text-xs font-mono">
                {(['all', 'unread', 'read'] as const).map((status) => (
                  <button
                    key={status}
                    onClick={() => updateFilter('readStatus', status)}
                    className={`min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 py-1 rounded uppercase tracking-wider transition-colors ${
                      filters.readStatus === status
                        ? 'bg-theme-accent text-on-accent font-bold'
                        : 'text-theme-text-muted hover:text-theme-text'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Timeframe */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-theme-text-muted mb-2 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                <span>Timeframe</span>
              </label>
              <select
                value={filters.dateRange}
                onChange={(e) => updateFilter('dateRange', e.target.value as any)}
                className="min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 w-full bg-theme-surface border border-theme-border rounded px-3 py-2 text-xs font-mono text-theme-text focus:outline-none focus:border-theme-accent"
              >
                <option value="all">All Time</option>
                <option value="today">Today (Past 24 Hours)</option>
                <option value="week">Past 7 Days</option>
                <option value="month">Past 30 Days</option>
              </select>
            </div>

            {/* 5. Sort Order */}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-theme-text-muted mb-2 flex items-center gap-1">
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Sort By</span>
              </label>
              <select
                value={filters.sortBy}
                onChange={(e) => updateFilter('sortBy', e.target.value as any)}
                className="min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 w-full bg-theme-surface border border-theme-border rounded px-3 py-2 text-xs font-mono text-theme-text focus:outline-none focus:border-theme-accent"
              >
                <option value="newest">Newest First (Publication Time)</option>
                <option value="relevance" disabled={!filters.searchQuery.trim()}>Search Relevance (when searching)</option>
                <option value="severity">Threat Severity (Highest First)</option>
                <option value="oldest">Oldest First</option>
                <option value="recently_read">Recently Read</option>
                <option value="recently_viewed">Recently Viewed</option>
              </select>
            </div>
          </div>

          {/* Popular Tag Quick Filter Pills */}
          <div className="mt-4 pt-4 border-t border-theme-border/60">
            <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted block mb-2">
              Filter by Threat Topic:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {POPULAR_TAGS.map((tag) => {
                const isActive = filters.selectedTag?.toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    onClick={() => updateFilter('selectedTag', isActive ? null : tag)}
                    className={`min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 font-mono text-xs px-2.5 py-1 rounded transition-colors ${
                      isActive
                        ? 'bg-theme-accent text-on-accent font-bold'
                        : 'bg-theme-surface text-theme-text-muted border border-theme-border hover:border-theme-accent hover:text-theme-text'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Active Filter Chips Bar */}
      {hasActiveFilters && (
        <div className="main-content-container mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center gap-2 text-xs font-mono bg-theme-accent-subtle/30 border-t border-theme-border">
          <span className="text-theme-accent font-bold uppercase tracking-wider">
            Active Filters:
          </span>

          {filters.watchlistOnly && (
            <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-600 dark:text-amber-300 px-2 py-0.5 rounded border border-amber-500/40 font-bold">
              <Target className="w-3 h-3 text-amber-500" />
              Watchlist Matches Only
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('watchlistOnly', false)} className="tap-44 cursor-pointer hover:text-rose-500 ml-1"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.severityFilter && filters.severityFilter !== 'all' && (
            <span className="inline-flex items-center gap-1 bg-rose-500/15 text-rose-500 px-2 py-0.5 rounded border border-rose-500/30 font-bold">
              <ShieldAlert className="w-3 h-3" />
              Min Severity: {filters.severityFilter.toUpperCase()}
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('severityFilter', 'all')} className="tap-44 cursor-pointer hover:text-rose-600 ml-1"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.searchQuery && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Query: "{filters.searchQuery}"
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('searchQuery', '')} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.selectedCategory && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Category: {filters.selectedCategory}
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('selectedCategory', null)} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.selectedSourceId && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Source: {feeds.find(f => f.id === filters.selectedSourceId)?.name || filters.selectedSourceId}
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('selectedSourceId', null)} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.selectedTag && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Tag: #{filters.selectedTag}
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('selectedTag', null)} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.readStatus !== 'all' && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Status: {filters.readStatus}
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('readStatus', 'all')} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.dateRange !== 'all' && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Date: {filters.dateRange}
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('dateRange', 'all')} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          {filters.sortBy === 'severity' && (
            <span className="inline-flex items-center gap-1 bg-theme-surface px-2 py-0.5 rounded border border-theme-border text-theme-text">
              Sorted by: Severity Score
              <button type="button" aria-label="Remove filter" onClick={() => updateFilter('sortBy', 'newest')} className="tap-44 cursor-pointer hover:text-theme-accent"><X className="w-3 h-3" /></button>
            </span>
          )}

          <button
            onClick={resetFilters}
            className="tap-44 text-theme-accent hover:underline font-bold ml-auto"
          >
            Clear All
          </button>
        </div>
      )}
    </div>
  );
};
