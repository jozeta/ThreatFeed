# Changelog

All notable changes to ThreatFeed are listed here, newest first.

The project has no tagged releases yet, so changes before 1.0.1 are grouped by date. Entries before November 2026 were reconstructed from the commit history.

## Unreleased

## 1.2.2 - 2026-12-30

- Touch: 44 px tap targets in the Customize sections dialog, the source add, edit and monitor dialogs, the alert rule editor and TV and dashboard mode, and for the in-sentence "Settings → Alert Rules" and "edit" links; desktop with a mouse is unchanged
- Safe areas: TV and dashboard mode and centred dialogs keep clear of the iPhone notch, home indicator and rounded corners; dialogs taller than the screen scroll from their top
- The feed debugger dialog is centred (it sat 12 px low and could run past the bottom of short screens)
- Alerts: a CVE you stopped watching while it was out of KEV and then watched again now alerts once when CISA restores it
- Security: the dev server listens on this machine only (`npm run dev -- --host` opens it to the local network); every GitHub Action is pinned to a commit SHA
- Dependencies: React 19, typescript-eslint 8.79.0, minimatch 11.0.31 (fixes GHSA-p9q2-3w37-w9wr in a build tool)

## 1.2.1 - 2026-12-27

- Touch: 44 px tap targets on phones and touch screens for the remaining small controls (KEV tab CVE ids, filter and range chips, bar rows, selects and search fields, CVSS slider, CVE panel buttons and links, side panel Close, Ransomware tabs and dropdowns, Watching controls, My Feed rule chips, article actions in lists and cards, the category dropdown); desktop with a mouse is unchanged
- Compact list: below 1024 px the time, badges and source sit under a full-width headline (headlines could shrink to nothing at 768 px)
- iPhone safe areas: the layout respects the notch and home indicator (`viewport-fit=cover`), including the bottom navigation and the link notice
- Theme: opacity variants of theme colours (`border-theme-border/60` and similar) now work, so those borders and tints show as intended instead of a bright grey or nothing
- Accent-coloured text reaches 4.5:1 contrast for every accent preset and custom colour, in both themes
- Triage notes are shown on KEV, Watching and My devices rows, not only on hover
- Alerts: a CVE re-added to KEV after a recorded removal (or removed again) alerts again; alert records from 1.2.0 don't cause repeat alerts
- Briefing exports carry the "KEV not loaded" note on device lines when it applies
- The header no longer collapses on scroll while keyboard focus is inside it or the threat popover is open
- Text on accent-coloured buttons and chips is black or white, whichever reads better on the chosen accent (white on Amber was 2.15:1)
- Header tabs: the active tab scrolls into view and an edge fade shows there is more; the category dropdown is narrower on tablets
- Phones: form fields use 16 px text (no zoom on focus), side panels are opaque with a dimmed page behind, the search placeholder fits, and compact list rows lose the extra empty space; small inline chips get a 44 px tap area (on touch they are at least 44 px wide and their rows are taller, so no tap area lies over neighbouring text)
- The KEV table fits tablets and shows a scroll cue; the Vulns tab shows no count while its data failed to load; actor and malware panels say when their data couldn't be loaded
- The CVE timeline keeps its layout on touch screens; a watched rule with extra conditions (such as "in KEV") also alerts when a CVE is restored to KEV

## 1.2.0 - 2026-12-27

- Threat level in the header (Normal / Elevated / High / Severe) from the last 7 days of KEV additions and zero-days on Apple, Android, Chrome and Microsoft, computed by the data job (`threat.json`); its popover shows the counts, the recent zero-days and the rules. Also in the TV footer
- KEV federal due dates: a "Due this week" list on the KEV tab and in the Briefing (Markdown and HTML exports too); the TV `kevDue` panel was already there
- KEV removals: the data job records CVEs CISA drops from the catalog (`kev-removed.json`, kept 90 days; a run that would remove more than 25 entries or shrink the catalog below 90% is ignored). The KEV tab shows what changed, the CVE panel says when a CVE was removed, and Watching alerts only on a confirmed removal
- Per-CVE triage: Not affected / Investigating / Patched / Exploited here with an optional note, on KEV, Watching and My devices rows and in the CVE panel; a "Not triaged" filter on KEV and Watching. Synced through Gist (with deletions) and kept in backups
- My devices in the Briefing: each saved device with how many exploited fixes it is missing, or that it is up to date or likely unsupported
- Saved searches show how many new stories matched since you last opened them, on their chips and in a new Saved searches section of My Feed (the seen times stay on this device)
- Zero-days per year: a card on Vulnerabilities → Exploit prediction counting exploited CVEs per year for Apple, Android, Chrome and Microsoft, with this year's list; says when its data is still loading or incomplete. A "Zero-days this year" TV panel
- Security workflow: Semgrep, gitleaks, npm audit and dependency review on pushes and pull requests (actions pinned to commit SHAs); a threat model in SECURITY.md

## 1.1.2 - 2026-12-26

- Privacy & Policy is off by default; installs whose category list is still the 1.1.1 default move to it (settings defaults step 4)
- A snapshot older than 6 hours no longer stands in for live fetches: every in-use feed is fetched live (automatic refreshes keep the per-feed cooldown)
- PWA: added the missing 192/512 px icons the manifest listed, a maskable icon and the iPhone home screen icon
- My devices (Android): a CVE listed in several bulletins counts once, at its first fix, so a fix the device already has isn't reported as missing; the month picker and the CVE timeline use the same rule
- Watching tab: entries such as `constructor` from a backup or Gist can't crash it; watched CVEs are validated on load and import
- An edited address of a default feed is kept across reloads (new per-feed `defaultUrl`); category and tags are never overwritten
- Restoring an older backup re-applies the default category moves; backups now also carry the applied moves, so a category you chose survives a restore
- A snapshot older than 6 hours still shows its stories as a fallback (filling gaps only) while every feed is fetched live; RSS ledger: a big story keeps its lead article's keys under the key cap, and linkless articles get no empty url key
- Feed images and links are checked for http(s) when parsed and applied; dates more than a day ahead count as undated
- Vulnerabilities tabs show loading and a retryable error while vulns.json is missing; device tabs say KEV isn't loaded instead of 0
- UI: 44 px tap targets on phones (header, toolbar, Sources rows, section order), confirm before deleting a custom feed, keyboard access to My Feed vuln alerts and Feed Health details, 24-hour times in the Reader and Feed Health, list skeletons while loading, `aria-pressed` on category toggles, an empty front page that names the setting that hides the stories, and at least one front-page category stays shown
- Data job: windowed ledger entries are pruned 30 days after last seen and match keys are capped (`seen.json` had grown to 5 MB); weekly stories are compact (1000 cap, fair share per day, full article count); an EUVD read cut short waits out the 6 h cadence; `cve-signals.json` is kept in the Action cache and the deploy stops rather than lose it; an empty SOFA feed keeps that OS's previous releases
- Dependencies: Vite 8.4.6 (dev server advisory GHSA-p4f5-76q4-ffq7), jsdom 31 (parse5 advisory), postcss-selector-parser 6.1.6; `.test.tsx` files now run

## 1.1.1 - 2026-12-16

- Only security categories are on by default: General Tech, Consumer Tech, Tech Guides & How-To, Platform Ecosystems, Gadgets, Swedish (Feber) and Swedish Tech start turned off. Installs whose category list is still the old default move to the new one (settings defaults step 3)
- SOFA Apple Security Releases and GrapheneOS Releases moved from Platform Ecosystems to Mobile Security (feeds.json 1.8)
- Data job: a week's collected stories are dropped from the feed ledger (`seen.json`) once its weekly digest is built

## 1.1.0 - 2026-12-16

- Apple tab: Apple security releases by day from SOFA (`data/platforms.json`, refreshed at most every 4 hours), with "Exploited (Apple)" and "In CISA KEV" kept apart, Background Security Improvements marked "(a)", an OS filter and end-of-support badges from endoflife.date
- Android tab: Android Security Bulletins and Pixel Update Bulletins by month from OSV (daily, 24 months), with counts by severity, type and component, critical and KEV-listed CVEs, and a note on short months
- My devices tab: an Apple OS version or Android patch level lists the exploited and critical CVEs fixed after it and the update to install; up to 10 saved devices (`myDevices`), kept in local backups but never sent to Gist sync
- CVE signals (`data/cve-signals.json`): exploited flags from EUVD, VulnCheck KEV (needs the optional `VULNCHECK_API_KEY` secret), MSRC and Chrome Releases; Exploit-DB IDs; Intruder cvemon trending. The CVE panel shows an Exploited section with source chips, first-seen date and KEV lag, Exploit-DB links and a timeline (audit FEAT-006); CVE rows get Exploited and Trending markers, and the Exploit prediction tab a Trending CVEs list
- CVSS scores show their source (NVD or CNA) and NVD's analysis status; the first data run with an older NVD cache refetches it once to record this
- KEV tab: Android, Apple and Chrome chips and a platform filter (`kevPlatform`)
- Front page: sections rank stories by corroboration (distinct sources) with an 18-hour half-life, and lead cards show "+N sources" with clustering off
- Briefing: Weekly mode (`?span=week`) with the most-covered stories and the week's KEV additions; new weekly RSS feed `data/feeds/weekly.xml`
- Alert rules: ransomware victim rules by country, sector and group, with a My Feed tab (audit FEAT-008)
- 44 new default feeds, among them the new categories Mobile Security, Swedish Tech and Gadgets; GSMArena and 9to5Toys move to Gadgets; Malpedia items are dated from their description
- Defaults: Gadgets, Consumer Tech and Swedish Tech are kept off the front page (Consumer Tech is no longer turned off app-wide); existing installs move only if they never changed those settings
- Feed Health lists the default feeds the snapshot couldn't fetch (every visitor fetches those live), and the data job logs them as a warning
- Images: smaller renditions from image servers that support them and a fix for HTML-escaped `&` in image URLs; new **No remote images** setting; images in article text load lazily without a referrer
- Removed the demo seed articles and their stock-photo requests
- Dependencies: `npm audit fix` for dev-only alerts (cross-spawn, minimatch, ws); `fflate` (dev) unpacks the OSV archive in the data job

## 1.0.2 - 2026-12-15

- Data job: a previous `snapshot.json` or `ransomware.json` that can't be read (anything but a 404) is retried, and if it still fails that file isn't written this run, so the 90-day victim history and per-group intel are no longer truncated for good; the deploy restores the published `snapshot`, `ransomware`, `vulns` and `nvd-cache` files when they are missing
- Data job: a failed CISA KEV download falls back to the published KEV list instead of publishing an empty one; an empty `actors.json` or `msrc.json` is no longer written
- The deploy workflow gives Pages and OIDC permissions to the deploy job only; the build job is read-only
- Backups and Gist sync validate every article state field (tags, folder, notes, timestamps), so a malformed backup can no longer crash Saved or the reader
- Gist sync carries custom feed removals (a new `feedLog`, ignored by older versions) and keeps one feed per address
- Read/viewed states of articles that are gone and older than the article age limit are pruned, and left out of backups and sync (bookmarked, tagged, filed or annotated ones are always kept)
- A proxy's `Retry-After` is honoured (up to 15 minutes): a proxy paused longer than 30 s is skipped for the rest of the refresh instead of being retried for every feed
- Feed Health keeps a feed's last success time after a failed fetch; relative item links resolve against the feed URL; undated items keep their first-seen date instead of jumping to the top on every refresh; a feed removed during a refresh doesn't come back until reload
- Reader Next/Prev (j/k) walk the list the article was opened from (Saved, Briefing, My Feed, Vulns, Ransomware, panels); browser or phone Back closes the reader
- Opening Unread no longer leaves the front page filtered to unread after Back
- Alert notifications are shown through the service worker (needed on Android), and clicking one opens the matching view
- The NVD daily chart includes today before 12:00 UTC; the System theme follows the OS light/dark switch; Patch Tuesday CVE chips fit a 375 px screen
- DOMPurify updated to 3.5.1 (GHSA-qm7q-q8h9-jg8q, GHSA-hrxw-jjj6-2g2j; ThreatFeed doesn't use the affected `SAFE_FOR_TEMPLATES` option)

## 1.0.1 - 2026-11-12

- README shows the current version, a "What's new" section and a captioned screenshot grid. The version (from `package.json`) is shown at the bottom of Settings, with a test.
- Security review (SEC-DOM-2): the card/headline text stripper decodes entities in an inert `DOMParser` document instead of a detached `innerHTML` (with tests); the reader's `dangerouslySetInnerHTML` is DOMPurify output and is marked as reviewed.
- Fixed: Sort By works on the chronological front page (newest-first stays the default; the "Earlier" divider only shows when newest-first). Package names match case-insensitively in every ecosystem (a `Saxon-HE` advisory now affects `saxon-he`); `#/vulns/npm?eco=<ecosystem>` keeps the filter when that file is loading or failed; two ecosystems with the same package name no longer share a React key; "My packages" wording on the Packages tab; the invalid-entry message explains that Go versions start with `v`
- New defaults (only settings you never changed move to them): TV and dashboards 30 s, X-Small tiles, Slow animation; the front page is chronological; the built-in Watchlist, My Stack and Watched CVEs rules start off, so My Feed starts empty (rules with notifications on stay on); the watchlist is trimmed to 21 key terms and vendors; Consumer Tech, Swedish (Feber) and Tech Guides & How-To are off in Categories in use
- The Vulns "npm packages" tab is now "Packages" with an ecosystem filter (`eco=`); Top weaknesses, Advisories by ecosystem and My packages moved to the left column; TV tiles and dashboard panels cover every watched ecosystem with a label; an advisory link opens from whichever ecosystem has it; the tab still works when the npm data fails to load
- Colour emoji in the interface are replaced by grey icons, and country flags by two-letter country codes (full name on hover)
- Fixed: on the dev server, TV and Dashboard left full screen right after entering it (React StrictMode); a click on a dashboard panel could bring back the same panel
- Typosquat warnings: a watched npm or PyPI package that is not itself popular but is very close to a popular name (one typo or swap in names of 6+ characters, the same name without `-_.`, an npm scope swap such as `types-node` for `@types/node`, or a popular name plus `-js`, `.js`, `-py`, `py-`, `python-`) gets an amber "Did you mean `requests`?" chip in Settings → My packages and on the Packages tab. It never notifies and can be dismissed per package; dismissals are backed up and synced (`typosquatDismissed`). The check runs on this device against `data/popular-packages.json`, which loads only while an npm or PyPI package is watched.
- Settings → "My packages" (was "My npm packages") also accepts PyPI, Maven, Go, NuGet and crates.io entries with a prefix (`pypi:requests@2.31.0`, `maven:group:artifact@1.0`, `go:`, `nuget:`, `cargo:`). They are stored in a separate `ecosystemPackages` list that syncs (deletions included) and is part of backups; old backups import with an empty list. They are matched on your device against GitHub's reviewed advisories for their ecosystem (`data/advisories-<eco>.json`, loaded only for ecosystems you watch, so npm-only lists download nothing new); an ecosystem whose file can't be loaded shows its packages as unknown ("no data"), never as not affected. The optional OSV.dev check sends each package with its ecosystem. The built-in alert rule, now "My packages", covers every ecosystem: npm alert keys are unchanged, so upgrading sends no burst of alerts, and a newly added package's existing advisories don't notify
- TV tiles and dashboard panels swap on click, tap, Enter or Space: the slot takes the next item at once with the normal transition and its timer restarts. It never opens the reader (the QR code does) and never counts as breaking news
- The Latest tab is gone: the front page is the newest-first stream (with the "Earlier" divider) while sections and clustering are off, which is now the default. TV and TV+ (mixed mode) live on the front page; old `#/latest…` links, kiosk links included, redirect to `#/…` with the same parameters. List and grid layouts on the front page are now always newest first, as Latest was; the front-page TV wall keeps the hidden-categories filter
- Vulnerabilities vendor filter is a curated allow-list by default (25 important vendors; others sit under "Other vendors" in Settings, "Show all vendors" restores the old everything-except-hidden mode). Installs with no hidden vendors move to the curated list; installs that hid vendors keep their filter
- Charts: donuts, ranked bars and histograms on Vulns (KEV by vendor, EPSS histogram, CVSS bands, critical CVEs per day by CWE family), the npm tab (severity, vulnerabilities vs malware, fix available, top CWEs, My packages), Ransomware → Victims (sector, group share, top 5 groups per day) and Briefing (categories, severity per day, top vendors)
- npm dashboard (`#/vulns/npm?dash=1`) and new chart panels on the Vulns and Ransomware dashboards; TV chart colours no longer depend on the app theme, and Unknown/Other are grey
- npm TV wall (`#/vulns/npm?tv=1`) with advisory tiles (Yours line, QR to the GitHub advisory); mixed mode adds npm tiles (at most 1 in 6), and advisories affecting your packages get the NEW badge when they arrive
- Page tab rows (Vulns, Ransomware, My Feed) and chip rows (My Feed, Bookmarks) wrap onto more lines instead of scrolling sideways
- npm vulnerability watch: Settings → My npm packages (`name` or `name@version`, synced and in backups) matched on your device against all reviewed GitHub npm advisories, with statuses (affected, not affected, no version, unknown) and a minimum safe version
- Vulnerabilities → npm packages tab: stats, per-day chart, filters, highlighted rows, My packages view, malware section (malicious and hijacked releases, 30 days) and a linkable advisory panel
- Optional "Also check full history with OSV.dev" for your npm packages (off by default, per device; sends package names and versions to Google's OSV service)
- Built-in "My npm packages" alert rule: one notification per new advisory affecting your packages or malicious release, plus a count badge on the npm tab
- Fourth RSS feed, data/feeds/npm.xml (reviewed npm advisories, last 7 days)
- Briefing: "Copy rich text" (HTML for pasting into mail or docs, with a Markdown fallback) and "Download .html"; the Markdown buttons stay
- Alert Rules: "Add from template: my stack" adds two disabled Vulns rules, "critical CVEs" (CVSS 9+) and "exploited" (KEV or EPSS 50%+), for the products in My Stack
- Watchlist badges: your own terms get a strong badge and the default terms a subtle one; Settings shows how many stories each term matched in 7 days
- Phones: a compact toolbar, and the view controls stay in the header on tabs without the Filter sheet, so the first headline starts higher
- Story grouping on the front page is faster (indexed instead of pairwise comparison, same groups)
- Feed HTML can no longer use the app's own CSS classes, and reader content is contained so it cannot cover the page
- "New since your last visit": the header shows how many stories arrived since you last had the page open ("37 new since 08:12") with a Catch up button that marks everything older as read, and Latest has an "Earlier" divider where those stories end. Nothing counts as new on a first visit. Stories count from when your browser first saw them, not from each refresh.
- Faster loading: the duplicate check finds near-identical titles through a word index instead of comparing every pair, and runs once per merge instead of twice (same results)
- The snapshot is about a quarter of its old size (2.7 MB instead of 10 MB, 0.57 MB instead of 2.4 MB compressed): article text now ships in per-day files that the reader loads when you open a story, and bookmarking a story stores its text with it (bookmarks still missing their text get it filled in once per session, and a copy without text never replaces it). The per-day files carry the last 30 days over from run to run; if a previous day can't be read, the run keeps the published files instead of writing partial ones
- Fonts are self-hosted instead of loaded from Google Fonts, and the built site sends a Content-Security-Policy (no inline scripts)
- ESLint (`npm run lint`) runs in CI, including a rule against unsanitized HTML in the DOM
- Gist sync no longer brings back muted keywords, watchlist/stack terms, saved searches, bookmark folders or alert rules that were deleted on another device (deletions are remembered for 90 days)
- CISA deadline highlights ("due today", this week, next 14 days) now use your local date instead of the UTC date, which was wrong for a few hours every day
- Titles in Japanese, Chinese, Russian, Greek, Arabic and accented Swedish are no longer treated as duplicates or merged into one story just because they share a Latin word
- Auto-refresh no longer re-applies an unchanged snapshot and pauses in background tabs (catches up when the tab becomes visible; tabs that can send alert notifications keep refreshing)
- Feeds added, imported or refreshed one by one while a refresh is running are now fetched right after it instead of being skipped
- Publish RSS feeds for news, vulnerabilities and ransomware (data/feeds/*.xml), with story and victim deep links

## 2026-11-02

- Upgrade dev tooling to fix 17 Dependabot alerts (3 critical): Vite 8, @vitejs/plugin-react 6, Vitest 4.1.12, tsx 4.23; `npm audit` now reports 0 vulnerabilities
- Add Dependabot config, security policy

## 2026-11-01

- Ignore macOS, Claude Code and secret files; add MIT license
- Add CLAUDE.md with project guidance for Claude Code

## 2026-10-31

- docs: TV mode implementation plan; spec keeps the sector card
- feat(data): daily-count history for dashboards (stats.json)
- fix(data): stats history counts a CVE once across days
- feat(tv): build TV tiles and sets from front page, briefing and ransomware data
- feat(tv): full-screen TV shell, settings and entry buttons
- fix(tv): leave full screen whenever the shell unmounts
- feat(tv): rotating news wall with fade, slide and reveal
- fix(tv): pick up late data, whole-line text, steady single set, no page scroll, wider front window
- fix(tv): clamp summaries inside a measured box, word trend direction
- feat(tv): dashboard figures for vulns and ransomware
- fix(tv): hide exploits delta when live exploit data is shallow
- feat(tv): vulnerability and ransomware dashboards
- fix(tv): dashboard chart readiness needs two live points; measure rows fractionally
- docs: TV and dashboard modes
- fix(tv): sets of five so every full screen gets a wide tile; drop short tails
- fix(tv): no critical bar for weeks before critical history exists
- fix(tv): exit goes back over the pushed history entry
- fix(tv): error boundary around the lazy TV shell; stats.json size budget log
- docs: TV mode v2 design (living tiles, sizes, dashboard panels)
- docs: TV v2 spec — Medium default, reveal one by one, categories setting
- docs: TV v2 plan; spec amended for the Large 2x2 hero
- feat(tv): interval in seconds, tile size setting, categories field
- feat: choose which news categories the app uses
- feat(tv): tile engine with jittered per-tile swaps, splits, merges and pages
- fix(tv): tile engine never stalls, fallback rotates items, keys stay unique
- feat(tv): useLivingWall drives per-tile swaps with pause on hidden tab
- fix(tv): useLivingWall ignores stale swaps after a rebuild, follows reduce-motion
- fix(ui): light-theme modals show the glass again
- feat(tv): living tile wall with sizes, per-tile transitions and page counter
- fix(tv): reveal swaps land when the leaving tile's 250 ms fade ends
- feat(tv): data for the new dashboard panels
- fix(tv): watchlist stack matches only consider the last 30 days
- feat(tv): dashboards swap panels like the wall, with count-up, growing bars and drawn lines
- fix(tv): 90-day victim bars skip weeks before history; count-up waits for the revealed cell
- docs: TV v2 and categories in use
- fix(sync): disabled categories stay local instead of being unioned
- fix(tv): debounce data-driven wall rebuilds and skip them when the first screen is unchanged; on-screen tiles keep their content
- fix(feeds): shown articles win near-duplicate checks over those of turned-off categories
- fix(filters): a category filter resets to All when its category is turned off
- feat(tv): animation speed setting and an X-Small size
- test(tv): speed factor keeps the JS out phase in step with the CSS
- docs: TV v3 design (unattended running, breaking news, QR, mixed mode, map, link settings)
- docs: TV v3 plan
- feat(tv): per-screen settings from the link; QR codes setting
- feat(tv): stale-data indicator, reload on new version and nightly, single exit
- fix(tv): uncached version check, no reload flash or cut animation, skip late nightly
- feat(tv): breaking news jumps the queue with a NEW badge
- fix(tv): breaking news only after the first sync and a settled wall; throttle detection
- feat(tv): QR codes on wide and big tiles
- feat(tv): mixed mode with Vulns numbers on the Latest wall
- fix(tv): keep content for every item the live wall holds, not the last render's
- feat(tv): ransomware world map panel
- fix(tv): refills refresh content again; on-screen tiles pinned per slot
- docs: TV v3
- fix(tv): QR code scales with the tile (40% of a wide tile, 35% of the hero, min 88px)
- fix(tv): final review follow-ups
- fix(tv): too few panels for a size steps to a roomier grid instead of columns
- chore(tv): step-down review cleanups
- fix(newspaper): fill the empty space under the lead story with the next stories
- fix(newspaper): feature + stack rows stack from the top and fill the shorter column
- fix(newspaper): stream fills settle without an update storm; keyboard-open briefs
- fix(newspaper): lead filler pool of 6 so a third row of briefs can fill wide gaps
- feat(tv): ten more dashboard panels for Vulns and Ransomware
- fix(tv): review fixes for the new dashboard panels

## 2026-10-30

- docs: design for custom alert rules and My Feed
- docs: implementation plan for custom alert rules
- feat(snapshot): keep CVSS 7–8.9 CVEs in vulns.json for alert rules
- fix(snapshot): keep capped products for CVSS 7–8.9 CVEs in the NVD cache
- fix(snapshot): bump NVD cache format to 3 so products get refetched
- feat(alerts): rule model and condition evaluation
- feat(alerts): built-in rules, duplicate and settings migration
- feat(alerts): alert engine with baselines, watched-CVE events and notification gap
- fix(alerts): no cveMatchesVulnRule flood on re-enable or vulns-less edits; stable watched-CVE news events
- feat(alerts): AlertMonitor sends one combined notification
- fix(alerts): hold alert checks until initial load and first refresh settle
- feat(alerts): My Feed page with News and Vulns tabs
- feat(alerts): Alert Rules settings with condition builder
- fix(alerts): block blank rule values, merge editor saves onto live rule, duplicate opens unsaved
- feat(alerts): sync alert rules, docs
- fix(alerts): validate condition value shapes so a malformed rule can't crash render
- fix(alerts): Watched CVEs duplicate stays event-driven
- fix(alerts): reload vulns.json for each new snapshot in the background monitors
- fix(alerts): only one tab runs alert checks, with the saved settings
- feat(alerts): review follow-ups for previews, data coverage and navigation
- fix: layout buttons work on Latest and My Feed news, disabled on My Feed vulns
- fix: newspaper layout on Latest and My Feed runs newest first
- docs: plan for intel expansion (feeds, modals, IoC links, monitors, Patch Tuesday, actors, trends, vendor pages)
- feat(feeds): add 45 verified security, IR, cloud, platform and IT feeds
- style: frosted dark-grey modal backdrop and glossy modal panels
- feat(reader): one-click IoC lookups
- fix(style): let per-panel --glass-base overrides reach .modal-glass
- feat(sources): keyword monitors via Google News RSS
- feat(vulns): Patch Tuesday tab from MSRC CVRF
- fix(vulns): full product lists and revised months for Patch Tuesday
- feat(actors): threat actor and malware profiles
- fix(actors): unambiguous Malpedia merges and stricter mention matching
- fix(nav): five-item phone bar with a More sheet; resilient actor chips
- feat(trends): week/month/year trends with a 400-day history
- fix(trends): never lose the history; weekly rollup over two years
- feat(vulns): vendor pages
- fix(vulns): vendor panel on top of page panels; looser NVD vendor spellings
- fix(ui): Sources modals close on Escape/backdrop and autofocus; shortcuts modal above panels
- docs: describe Patch Tuesday, actors, trends, vendor pages and keyword monitors
- fix(msrc): refetch the newest month only when revised, space failed retries; check CVE field shapes
- perf(startup): load Patch Tuesday, actor and trend data on demand only
- fix(nav): desktop tabs fit beside the category and watchlist controls
- ci: restore the published msrc.json and actors.json if the snapshot left them missing
- fix(ui): Escape closes the shortcuts modal alone; regression tests for panel stacking and trends
- docs: plan for reference glass panels, entity links, tag panels and plots
- feat(ui): reference glass side panels with slide-in and fading backdrop
- style: darker dimming beside side panels and behind modals
- style: blur the page behind the dimmed area
- style: darker dim beside panels
- style: near-black dim instead of grey
- style: slightly more see-through dim
- fix(ui): modal blur sees the page again; no double blur beside stacked panels
- refactor(nav): drop Trends and Actors tabs; detail panels open from any page
- feat(data): entities.json and the entity linker
- feat(ui): vendors, groups, actors, malware and CVEs link to their panels
- fix(ui): reader keys pause under a panel; vendor links need their capital
- feat(ui): every tag opens a list of matching articles and vulns
- fix(ui): tag lists leave out leak-site posts; category labels open their tag
- feat(ui): severity-over-time scatter, mention trends and Patch Tuesday heatmap
- feat(ui): micro-animations for cards, chips, tabs, panels and charts
- fix(ui): shadowless lift on borderless cards, exact count-up decimals, hover-only lift
- docs: entity links, tag panels, plots; Trends and Actors tabs removed
- fix(routing): closing a panel goes Back, reading from one closes them all
- fix(entities): read only entities.json version 1 or an unversioned file
- fix(keys): hold global shortcuts while a side panel is open
- fix(panels): a panel opened over the reader dims the reader
- fix(ui): cards transition only what they change, not transition-all
- fix(routing): a panel swapped under the same key still closes Back
- docs: TV mode and dashboard mode design

## 2026-10-29

- feat: Vulnerabilities & KEV page with KEV, NVD, EPSS and GitHub advisory data
- feat: collapse the masthead after scrolling about 10 cm
- feat: vendor filter, CVSS scores and clickable breakdowns on the Vulns page
- feat: lazy vulns data, incremental NVD, source status, CVE watchlist, shareable links
- feat: enrich the Vulns and Ransomware pages
- fix: adapt the leak-site activity chart to the history available
- feat: richer ransomware group information and a Groups tab

## 2026-10-28

- feat: feed snapshot, exploitation intel, briefing views, and reliability fixes
- feat(feed-health): show when and how each feed was updated; remove Cloudflare Worker
- fix(sw): load pages network-first so new deploys show on the first visit
- chore: Node 22, PR-only CI, retire broken feeds, live fallback, smaller snapshot
- fix: remove demo bookmarks from seed articles
- fix(deploy): run the snapshot schedule at :07/:37 instead of :00/:30
- feat: Ransomware & Breaches tracker with structured leak-site and breach data
- test: add temporary schedule canary workflow
- test: remove temporary schedule canary workflow

## 2026-09-24

- Initial commit: ThreatFeed — Security Intelligence Daily RSS Reader
- Fix 401 error: switch to allorigins proxy gateway, add auto-fallback and seed articles
- Fix: enforce configured proxy gateway to eliminate un-proxied CORS errors and add mobile-web-app-capable meta tag
- Add referrerPolicy=no-referrer to prevent CDN hotlink blocks on article images
- feat: enhance newspaper layout variance, typography (Arial/Sans), and width controls
- fix(newspaper): eliminate gaps between articles with multi-article column packing
- feat: expand feed registry with verified security and tech publications, dynamic category filters
- fix: resolve empty categories with normalized matching, parser inheritance, and comprehensive seed data
- feat: threat intel features and GitHub Pages deployment
- docs: add live GitHub Pages URL to README
