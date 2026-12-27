import React, { useMemo } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useFeeds } from '../../context/FeedContext';
import { KeywordListEditor } from './KeywordListEditor';
import { Database, Server, EyeOff, Layers } from 'lucide-react';

const sectionClass = 'bg-theme-surface p-6 rounded-xl border border-theme-border space-y-6';
const heading = (icon: React.ReactNode, title: string, text: string) => (
  <div className="flex items-center gap-2 pb-2 border-b border-theme-border">
    {icon}
    <div>
      <h2 className="font-serif text-xl font-bold text-theme-text">{title}</h2>
      <p className="font-serif text-xs text-theme-text-muted">{text}</p>
    </div>
  </div>
);
const toggleClass = (on: boolean) =>
  `press min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 px-3 py-1.5 rounded border text-xs font-mono transition-colors ${on ? 'bg-theme-accent text-on-accent border-theme-accent font-bold' : 'bg-theme-card border-theme-border text-theme-text-muted hover:text-theme-text'}`;

export const IntelligenceSettings: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const { feeds, cveIntel } = useFeeds();
  const categories = useMemo(() => Array.from(new Set(feeds.map((f) => f.category))).filter(Boolean).sort(), [feeds]);

  const inUse = categories.filter((c) => !settings.disabledCategories.includes(c));
  const shownOnFront = inUse.filter((c) => !settings.frontPageHiddenCategories.includes(c));

  const toggleInUse = (category: string) => {
    const off = settings.disabledCategories;
    updateSettings({ disabledCategories: off.includes(category) ? off.filter((c) => c !== category) : [...off, category] });
  };

  const toggleCategory = (category: string) => {
    const hidden = settings.frontPageHiddenCategories;
    updateSettings({ frontPageHiddenCategories: hidden.includes(category) ? hidden.filter((c) => c !== category) : [...hidden, category] });
  };

  return (
    <>
      <section className={sectionClass}>
        {heading(<Database className="w-5 h-5 text-theme-accent" />, 'Data Source', 'Where articles come from.')}
        <div className="flex flex-wrap gap-2">
          <button aria-pressed={settings.dataSource !== 'live'} className={toggleClass(settings.dataSource !== 'live')} onClick={() => updateSettings({ dataSource: 'snapshot' })}>
            Server snapshot + live (recommended)
          </button>
          <button aria-pressed={settings.dataSource === 'live'} className={toggleClass(settings.dataSource === 'live')} onClick={() => updateSettings({ dataSource: 'live' })}>
            Live only (through the CORS gateway)
          </button>
        </div>
        <p className="text-xs font-serif text-theme-text-muted">
          The published site carries a snapshot of every default feed, rebuilt every 30 minutes on GitHub, plus CISA KEV and EPSS data for
          the CVEs mentioned. With the snapshot, only feeds you added yourself are fetched live. {Object.keys(cveIntel).length > 0
            ? `Exploitation data is loaded for ${Object.keys(cveIntel).length} CVEs.`
            : 'No snapshot has been loaded yet (local development builds have none unless you run "npm run snapshot").'}
        </p>
      </section>

      <section id="stack-settings" className={sectionClass}>
        {heading(<Server className="w-5 h-5 text-sky-500" />, 'My Stack', 'Products and vendors you actually run. Matching stories get a "Your stack" badge, rank higher, and get their own briefing section.')}
        <KeywordListEditor
          label="Products in your stack"
          keywords={settings.stackKeywords}
          onChange={(stackKeywords) => updateSettings({ stackKeywords })}
          placeholder="e.g. FortiGate, Okta, Exchange, Kubernetes…"
          emptyText="No products yet."
          chipClassName="bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30"
        />
      </section>

      <section className={sectionClass}>
        {heading(<Layers className="w-5 h-5 text-theme-text-muted" />, 'Categories in use', 'Turned-off categories disappear from the whole app: tabs, search, Briefing, trends, alerts and TV mode. Bookmarks are kept.')}
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => {
            const on = !settings.disabledCategories.includes(category);
            const last = on && inUse.length <= 1;
            // Turning off the only category left on the front page would empty it
            const lastOnFront = on && shownOnFront.length === 1 && shownOnFront[0] === category;
            return (
              <button key={category} aria-pressed={on} onClick={() => toggleInUse(category)} disabled={last || lastOnFront} className={`min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 ${toggleClass(on)} disabled:opacity-60 disabled:cursor-not-allowed`} title={last ? 'At least one category stays on' : lastOnFront ? 'Show another category on the front page first' : on ? 'Click to turn off' : 'Click to turn on'}>
                {category}
              </button>
            );
          })}
        </div>
      </section>

      <section id="mute-settings" className={sectionClass}>
        {heading(<EyeOff className="w-5 h-5 text-theme-text-muted" />, 'Mute Rules', 'Cut the noise: muted terms hide articles everywhere (bookmarks excepted); hidden categories only leave the newspaper front page.')}
        <KeywordListEditor
          label="Muted keywords"
          keywords={settings.mutedKeywords}
          onChange={(mutedKeywords) => updateSettings({ mutedKeywords })}
          placeholder="e.g. deal, giveaway, sponsored…"
          emptyText="Nothing muted."
          chipClassName="bg-theme-surface text-theme-text-muted border-theme-border"
        />
        <div className="space-y-2">
          <label className="block text-xs font-mono uppercase tracking-wider text-theme-text-muted">Categories on the front page</label>
          <div className="flex flex-wrap gap-2">
            {inUse.map((category) => {
              const shown = !settings.frontPageHiddenCategories.includes(category);
              const last = shown && shownOnFront.length <= 1;
              return (
                <button key={category} aria-pressed={shown} onClick={() => toggleCategory(category)} disabled={last} className={`min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 ${toggleClass(shown)} disabled:opacity-60 disabled:cursor-not-allowed`} title={last ? 'At least one category stays on the front page' : shown ? 'Click to hide from the front page' : 'Click to show on the front page'}>
                  {category}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
};
