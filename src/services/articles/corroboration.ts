import type { Article, StoryCluster } from '../../types';

/**
 * Corroboration ranking for the newspaper front page (feedrank-style):
 *
 *   score = (importance + 1) × (1 + log2(distinct sources)) × 0.5^(age in hours / 18)
 *
 * - `importance` is calculateImportance (tags, severity, stack match, …); +1 keeps a zero-importance story
 *   above zero, so recency and coverage still order it.
 * - Distinct sources come from clusterArticles: a story two outlets carry scores ×2, four outlets ×3.
 * - The half-life of 18 hours means yesterday's story needs about twice today's weight to stay level.
 * Undated stories decay to 0 and sort last; a future date counts as now.
 */
export const CORROBORATION_HALF_LIFE_HOURS = 18;

const HOUR_MS = 3_600_000;

export function recencyDecay(publishedAt: string, now: number, halfLifeHours = CORROBORATION_HALF_LIFE_HOURS): number {
  const t = Date.parse(publishedAt);
  if (Number.isNaN(t)) return 0;
  const ageHours = Math.max(0, now - t) / HOUR_MS;
  return Math.pow(0.5, ageHours / halfLifeHours);
}

export function corroborationScore(importance: number, sources: number, decay: number): number {
  return (Math.max(0, importance) + 1) * (1 + Math.log2(Math.max(1, sources))) * decay;
}

/**
 * Distinct sources per story, keyed by the cluster's primary article id; only stories with two or more
 * sources are listed (the rest count as one). The related articles are not keyed: with clustering display
 * off they still show as their own cards, and boosting every copy would fill the top with one story.
 */
export function corroborationCounts(clusters: StoryCluster[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of clusters) {
    if (c.clusterSize < 2) continue;
    const sources = new Set([c.primaryArticle.sourceId, ...c.relatedArticles.map(r => r.sourceId)]);
    if (sources.size >= 2) counts.set(c.primaryArticle.id, sources.size);
  }
  return counts;
}

/** A new array ordered by corroboration score, highest first; ties go newest first. O(n log n). */
export function rankByCorroboration(
  list: Article[],
  opts: { importance: (a: Article) => number; sources: Map<string, number>; now: number },
): Article[] {
  return list
    .map(a => {
      const time = Date.parse(a.publishedAt);
      return {
        a,
        time: Number.isNaN(time) ? 0 : time,
        score: corroborationScore(opts.importance(a), opts.sources.get(a.id) ?? 1, recencyDecay(a.publishedAt, opts.now)),
      };
    })
    .sort((x, y) => y.score - x.score || y.time - x.time)
    .map(x => x.a);
}
