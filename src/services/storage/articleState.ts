import type { Article } from '../../types';

/** A per-article read/bookmark record, as stored in the articleState store, backups and the sync Gist */
export interface ArticleStateRecord {
  id: string;
  read: boolean;
  viewed: boolean;
  bookmarked: boolean;
  customTags?: string[];
  readAt?: string;
  viewedAt?: string;
  bookmarkedAt?: string;
  bookmarkFolder?: string;
  bookmarkNotes?: string;
  updatedAt?: string; // last change of any field; lets sync pick the newer state (incl. un-bookmarking)
}

const MAX_TAGS = 50;
const MAX_TAG_LENGTH = 100;
const MAX_FOLDER_LENGTH = 200;
const MAX_NOTES_LENGTH = 20_000;

const TIME_FIELDS = ['readAt', 'viewedAt', 'bookmarkedAt', 'updatedAt'] as const;

const isoTime = (v: unknown): string | undefined =>
  typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : undefined;

const cappedString = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' ? v.slice(0, max) : undefined;

/** Custom tags: strings only, trimmed, non-empty, deduplicated case-insensitively (first spelling wins), capped */
export function cleanCustomTags(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of v) {
    if (typeof tag !== 'string') continue;
    const t = tag.trim().slice(0, MAX_TAG_LENGTH);
    const key = t.toLowerCase();
    if (!t || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** The validated optional fields (tags, folder, notes, timestamps); malformed ones are left out */
function cleanOptionalFields(raw: Record<string, unknown>): Partial<ArticleStateRecord> {
  const out: Partial<ArticleStateRecord> = {};
  const tags = cleanCustomTags(raw.customTags);
  if (tags) out.customTags = tags;
  for (const field of TIME_FIELDS) {
    const t = isoTime(raw[field]);
    if (t) out[field] = t;
  }
  const folder = cappedString(raw.bookmarkFolder, MAX_FOLDER_LENGTH);
  if (folder !== undefined) out.bookmarkFolder = folder;
  const notes = cappedString(raw.bookmarkNotes, MAX_NOTES_LENGTH);
  if (notes !== undefined) out.bookmarkNotes = notes;
  return out;
}

/**
 * Validates an untrusted article state (backup, Gist). Keeps only known fields of the right type: flags are booleans
 * (anything else is false), timestamps ISO strings, tags a string list, folder and notes length-capped strings.
 */
export function sanitizeArticleState(raw: unknown): ArticleStateRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  return {
    id: r.id,
    read: r.read === true,
    viewed: r.viewed === true,
    bookmarked: r.bookmarked === true,
    ...cleanOptionalFields(r),
  };
}

/** An article from a backup or Gist with its state fields (tags, folder, notes, timestamps) validated the same way */
export function withSanitizedStateFields(a: Article): Article {
  const raw = a as unknown as Record<string, unknown>;
  const { customTags, readAt, viewedAt, bookmarkedAt, bookmarkFolder, bookmarkNotes } = cleanOptionalFields(raw);
  return { ...a, customTags, readAt, viewedAt, bookmarkedAt, bookmarkFolder, bookmarkNotes };
}
