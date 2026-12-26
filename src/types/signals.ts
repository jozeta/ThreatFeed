// Contracts for the two data files added in 1.1.0. Both are written by the snapshot job (scripts/sources/*) and read by
// the client; keep the shapes in step on both sides. Every source fails soft: the job keeps the previous published
// copy of a section when a fetch fails, and records when each section was last fetched in `updates`.

/** One Apple security release, from SOFA (macadmins, Apache-2.0) */
export interface AppleRelease {
  os: 'macOS' | 'iOS' | 'iPadOS' | 'Safari' | 'tvOS' | 'watchOS' | 'visionOS';
  version: string; // e.g. "27.3" or "26.7.3"
  name: string; // SOFA's update name, e.g. "iOS 27.3"
  date: string; // YYYY-MM-DD
  url?: string; // Apple's security content page
  cves: string[]; // every CVE the release fixes
  exploited: string[]; // CVEs Apple says may have been exploited (SOFA ActivelyExploitedCVEs)
  bsi?: boolean; // a Background Security Improvement rather than a full update
}

/** One CVE from an Android Security Bulletin, from OSV's Android data (CC-BY 4.0) */
export interface AndroidCve {
  id: string; // CVE ID (OSV aliases resolved; ASB-A-… records without a CVE are dropped)
  spl: string; // security patch level that fixes it, YYYY-MM-DD
  severity?: string; // Critical / High / Moderate / Low, as the bulletin rates it
  component?: string; // e.g. "Framework", "System", "Qualcomm components"
  type?: string; // e.g. "EoP", "RCE", "ID", "DoS"
  pixel?: boolean; // from the Pixel Update Bulletin rather than the ASB
}

/** One month of Android bulletins (ASB plus Pixel) */
export interface AndroidBulletin {
  month: string; // YYYY-MM
  url: string; // the ASB page for the month
  pixelUrl?: string;
  cves: AndroidCve[];
}

/** Support status of one OS or device line, from endoflife.date (MIT) */
export interface EolEntry {
  product: 'ios' | 'ipados' | 'macos' | 'android' | 'iphone' | 'ipad' | 'pixel' | 'samsung-mobile' | 'windows' | 'chrome';
  cycle: string; // e.g. "17", "Pixel 7"
  label: string; // display name, e.g. "iOS 17"
  eol: boolean; // past end of life (no security updates)
  eolDate?: string; // YYYY-MM-DD
  maintained: boolean;
}

/** data/platforms.json */
export interface PlatformData {
  generatedAt: string;
  updates: Partial<Record<'apple' | 'android' | 'eol', string>>; // ISO time each section was last fetched successfully
  apple: AppleRelease[]; // newest first, last 24 months
  android: AndroidBulletin[]; // newest first, last 24 months
  eol: EolEntry[];
}

/** A source other than CISA KEV that says a CVE is exploited in the wild */
export type ExploitedSourceId = 'euvd' | 'vulncheck' | 'msrc' | 'apple' | 'chrome';

export interface ExploitedSource {
  source: ExploitedSourceId;
  date?: string; // YYYY-MM-DD the source first flagged it, when it says
}

/** data/cve-signals.json */
export interface CveSignals {
  generatedAt: string;
  updates: Partial<Record<'euvd' | 'vulncheck' | 'exploitdb' | 'trending', string>>;
  /** ISO time of the last fetch that ran but didn't finish (EUVD's page cap); it waits out the cadence too */
  attempts?: Partial<Record<'euvd' | 'vulncheck' | 'exploitdb' | 'trending', string>>;
  exploited: Record<string, ExploitedSource[]>; // CVE → sources besides CISA KEV (KEV stays in vulns.json)
  exploitDb: Record<string, number[]>; // CVE → Exploit-DB IDs (IDs only; the exploits themselves are not copied)
  trending: { cve: string; rank: number }[]; // Intruder cvemon's most-discussed CVEs, rank 1 first
  trendingAt?: string; // the cvemon list's own timestamp
}
