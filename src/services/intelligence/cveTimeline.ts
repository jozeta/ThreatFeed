/**
 * One CVE's life so far, for the CVE panel: published → first PoC → exploited (each source) → KEV → patches
 * (Microsoft, Apple, Android) → news coverage. Built from data already loaded; undated events are left out.
 */
import type { Article, MsrcData } from '../../types';
import type { AndroidBulletin, AndroidCve, PlatformData } from '../../types/signals';
import type { ExploitedEvidence } from './exploited';

export type TimelineKind = 'published' | 'poc' | 'exploited' | 'kev' | 'patch' | 'news';

export interface TimelineEvent {
  date: string; // YYYY-MM-DD
  kind: TimelineKind;
  label: string;
  detail?: string; // e.g. the article title
  url?: string;
  articleId?: string; // news events open in the reader
}

export interface CveTimelineInput {
  cve: string;
  published?: string; // NVD publication time
  pocDate?: string; // first public proof of concept, when known
  exploited?: ExploitedEvidence[]; // from exploitedSources (KEV included)
  msrc?: MsrcData | null;
  platforms?: PlatformData | null;
  news?: Pick<Article, 'id' | 'title' | 'sourceName' | 'publishedAt'>[];
}

const KIND_ORDER: TimelineKind[] = ['published', 'poc', 'exploited', 'kev', 'patch', 'news'];
const DAY = /^\d{4}-\d{2}-\d{2}/;
const dayOf = (v: string | undefined) => (v && DAY.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10))) ? v.slice(0, 10) : undefined);
const MAX_NAMES = 3;

export function buildCveTimeline({ cve, published, pocDate, exploited = [], msrc, platforms, news = [] }: CveTimelineInput): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const push = (date: string | undefined, event: Omit<TimelineEvent, 'date'>) => {
    const day = dayOf(date);
    const { url, ...rest } = event;
    if (day) events.push({ date: day, ...rest, ...(url ? { url } : {}) });
  };

  push(published, { kind: 'published', label: 'Published (NVD)' });
  push(pocDate, { kind: 'poc', label: 'First public proof of concept' });
  for (const e of exploited) {
    if (e.source === 'kev') push(e.date, { kind: 'kev', label: 'Added to CISA KEV', url: e.url });
    else push(e.date, { kind: 'exploited', label: `Exploited: ${e.label}`, url: e.url });
  }

  // Patches: the Patch Tuesday that fixed it, the first Apple releases, the Android bulletin
  const month = msrc?.months.find((m) => m.cves.some((c) => c.cve === cve));
  if (month) {
    push(month.released, {
      kind: 'patch', label: `Microsoft patch: ${month.title.replace(/ Security Updates$/, '')}`,
      url: `https://msrc.microsoft.com/update-guide/vulnerability/${encodeURIComponent(cve)}`,
    });
  }
  const apple = (platforms?.apple ?? []).filter((r) => r.cves.includes(cve)).sort((a, b) => a.date.localeCompare(b.date));
  if (apple.length) {
    const first = apple.filter((r) => r.date === apple[0].date);
    const names = first.slice(0, MAX_NAMES).map((r) => r.name).join(', ') + (first.length > MAX_NAMES ? ` +${first.length - MAX_NAMES}` : '');
    push(first[0].date, { kind: 'patch', label: `Apple fix: ${names}`, url: first.find((r) => r.url)?.url });
  }
  // A CVE can be listed in several bulletins: the first fix is the lowest patch level, the ASB's on a tie
  let android: { b: AndroidBulletin; hit: AndroidCve } | undefined;
  for (const b of platforms?.android ?? []) {
    for (const hit of b.cves) {
      if (hit.id !== cve) continue;
      if (!android || hit.spl < android.hit.spl || (hit.spl === android.hit.spl && android.hit.pixel && !hit.pixel)) android = { b, hit };
    }
  }
  if (android) {
    const { b, hit } = android;
    push(hit.spl, { kind: 'patch', label: `${hit.pixel ? 'Pixel' : 'Android'} bulletin ${b.month}`, url: hit.pixel ? b.pixelUrl ?? b.url : b.url });
  }

  // News: the first article and, when there are more, the latest
  const dated = news.filter((a) => dayOf(a.publishedAt)).sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  if (dated.length) {
    const first = dated[0];
    push(first.publishedAt, { kind: 'news', label: `First news: ${first.sourceName}`, detail: first.title, articleId: first.id });
    const last = dated[dated.length - 1];
    if (last !== first) {
      push(last.publishedAt, { kind: 'news', label: `Latest news (${dated.length} articles): ${last.sourceName}`, detail: last.title, articleId: last.id });
    }
  }

  return events.sort((a, b) => a.date.localeCompare(b.date) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}
