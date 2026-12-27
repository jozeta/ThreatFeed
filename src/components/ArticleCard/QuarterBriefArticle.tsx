import React, { useMemo } from 'react';
import { EntityText } from '../EntityText';
import { TagChip } from '../TagChip';
import { Article } from '../../types';
import { ArticleImage } from '../Common/ArticleImage';
import { IMAGE_WIDTH } from '../../services/images';
import { ArticleActions } from '../Common/ArticleActions';
import { formatRelativeTime } from '../../utils/date';
import { SeverityBadge, WatchlistBadge, StackBadge } from '../Common/ThreatBadges';
import { checkWatchlistMatch } from '../../services/intelligence/watchlist';
import { useSettings } from '../../context/SettingsContext';

interface QuarterBriefArticleProps {
  article: Article;
  onOpen: () => void;
  withImage?: boolean;
}

export const QuarterBriefArticle: React.FC<QuarterBriefArticleProps> = ({
  article,
  onOpen,
  withImage = true,
}) => {
  const { settings } = useSettings();
  const watchlistMatch = useMemo(
    () => checkWatchlistMatch(article, settings.watchlistKeywords),
    [article, settings.watchlistKeywords]
  );

  return (
    <article
      onClick={onOpen}
      className={`lift group cursor-pointer flex flex-col h-full p-4 rounded-lg bg-theme-surface border border-theme-border hover:border-theme-accent/50 ${
        article.read ? 'opacity-85' : 'opacity-100 shadow-sm'
      }`}
    >
      {withImage && (
        <div className="w-full mb-3 rounded overflow-hidden border border-theme-border/40">
          <ArticleImage
            src={article.image}
            alt={article.title}
            sourceName={article.sourceName}
            category={article.categories[0] || 'Security'}
            aspectClass="aspect-video max-h-36"
            targetWidth={IMAGE_WIDTH.card}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <SeverityBadge severity={article.severity} />
          <StackBadge article={article} />
          {watchlistMatch.matched && (
            <WatchlistBadge terms={watchlistMatch.matchedTerms} />
          )}
          <span className="font-mono text-[10px] font-bold text-theme-accent uppercase truncate">
            {article.sourceName}
          </span>
        </div>
        <time className="font-mono text-[10px] text-theme-text-muted flex-shrink-0">
          {formatRelativeTime(article.publishedAt)}
        </time>
      </div>

      <h4 className="font-serif text-sm sm:text-base font-bold text-theme-text group-hover:text-theme-accent transition-colors leading-snug mb-2 line-clamp-3">
        {article.title}
      </h4>

      {article.description && (
        <p className="font-serif text-xs text-theme-text-muted line-clamp-2 leading-relaxed mb-3">
          <EntityText text={article.description} context={article.title} />
        </p>
      )}

      <div className="mt-auto pt-2 border-t border-theme-border/40 flex items-center justify-between gap-1 max-sm:flex-wrap [@media(pointer:coarse)]:flex-wrap">
        {article.tags[0] || article.categories[0] ? (
          <TagChip tag={article.tags[0] || article.categories[0]} className="font-mono text-[9px] uppercase px-1 rounded bg-theme-card text-theme-text-muted hover:text-theme-accent min-w-0 max-w-[80px]">
            <span className="block truncate">{article.tags[0] ? `#${article.tags[0]}` : article.categories[0]}</span>
          </TagChip>
        ) : <span />}
        <ArticleActions article={article} compact onOpenReader={onOpen} />
      </div>
    </article>
  );
};
