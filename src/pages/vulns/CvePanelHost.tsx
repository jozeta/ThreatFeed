import React, { useMemo } from 'react';
import { Article, OpenArticle } from '../../types';
import { useSettings } from '../../context/SettingsContext';
import { useVulns } from '../../hooks/useVulns';
import { useFeeds } from '../../context/FeedContext';
import { useCveSignals } from '../../hooks/useCveSignals';
import { usePlatforms } from '../../hooks/usePlatforms';
import { useKevRemoved } from '../../hooks/useKevRemoved';
import { articlesByCve } from './shared';
import { CvePanel } from './CvePanel';
import { activeTriage } from '../../services/triage';

/** The CVE panel (?cve=…), mounted once by the app over any page; vulns.json only loads once one is opened */
export const CvePanelHost: React.FC<{ cve: string; articles: Article[]; onOpenArticle: OpenArticle; onClose: () => void }> = ({ cve, articles, onOpenArticle, onClose }) => {
  const vulns = useVulns();
  // Exploitation flags, Exploit-DB IDs and trending (cve-signals.json) and Apple/Android fixes (platforms.json) load
  // with the first panel; Patch Tuesday data is used only when another view already loaded it
  const signals = useCveSignals().data;
  const platforms = usePlatforms().data;
  const { msrc } = useFeeds();
  const kevRemoved = useKevRemoved();
  const { settings, updateSettings } = useSettings();
  const watched = settings.watchedCves;
  const news = useMemo(() => articlesByCve(articles).get(cve) ?? [], [articles, cve]);
  return (
    <CvePanel
      cve={cve}
      vulns={vulns}
      signals={signals}
      platforms={platforms}
      msrc={msrc}
      kevRemoved={kevRemoved}
      news={news}
      watched={watched.includes(cve)}
      onToggleWatch={() => updateSettings({ watchedCves: watched.includes(cve) ? watched.filter((c) => c !== cve) : [...watched, cve] })}
      triage={activeTriage(settings.cveTriage, cve)}
      onTriage={(next) => updateSettings({ cveTriage: { ...settings.cveTriage, [cve.toUpperCase()]: next } })}
      onOpenArticle={onOpenArticle}
      onClose={onClose}
    />
  );
};
