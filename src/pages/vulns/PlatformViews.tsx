import React from 'react';
import type { PlatformData } from '../../types/signals';
import { usePlatforms } from '../../hooks/usePlatforms';
import { ApplePatchesTab } from './ApplePatchesTab';
import { AndroidPatchesTab } from './AndroidPatchesTab';
import { MyDevicesTab } from './MyDevicesTab';

interface ViewProps {
  kevIds: ReadonlySet<string>;
  kevLoaded: boolean; // false while vulns.json (the KEV catalog) isn't loaded: say so instead of counting 0
  onOpenCve: (cve: string) => void;
  onOpenDevices: () => void;
  noData: React.ReactNode;
}

/** Loads data/platforms.json only once one of the Apple, Android or My devices tabs is opened */
const WithPlatforms: React.FC<{ what: string; has: (d: PlatformData) => boolean; noData: React.ReactNode; children: (d: PlatformData) => React.ReactNode }> = ({ what, has, noData, children }) => {
  const { data, loading, error } = usePlatforms();
  if (loading) return <p className="text-xs font-mono text-theme-text-muted animate-pulse">Loading {what}…</p>;
  if (error || !data) return <p className="text-sm font-serif text-theme-text-muted">The {what} couldn't be loaded ({error ?? 'no data'}). Try again later.</p>;
  return has(data) ? <>{children(data)}</> : <>{noData}</>;
};

export const ApplePatchesView: React.FC<ViewProps> = ({ kevIds, kevLoaded, onOpenCve, onOpenDevices, noData }) => (
  <WithPlatforms what="Apple security releases" has={(d) => d.apple.length > 0} noData={noData}>
    {(d) => <ApplePatchesTab data={d} kevIds={kevIds} kevLoaded={kevLoaded} onOpenCve={onOpenCve} onOpenDevices={onOpenDevices} />}
  </WithPlatforms>
);

export const AndroidPatchesView: React.FC<ViewProps> = ({ kevIds, kevLoaded, onOpenCve, onOpenDevices, noData }) => (
  <WithPlatforms what="Android security bulletins" has={(d) => d.android.length > 0} noData={noData}>
    {(d) => <AndroidPatchesTab data={d} kevIds={kevIds} kevLoaded={kevLoaded} onOpenCve={onOpenCve} onOpenDevices={onOpenDevices} />}
  </WithPlatforms>
);

export const MyDevicesView: React.FC<Omit<ViewProps, 'onOpenDevices'>> = ({ kevIds, kevLoaded, onOpenCve, noData }) => (
  <WithPlatforms what="Apple and Android patch data" has={(d) => d.apple.length > 0 || d.android.length > 0} noData={noData}>
    {(d) => <MyDevicesTab data={d} kevIds={kevIds} kevLoaded={kevLoaded} onOpenCve={onOpenCve} />}
  </WithPlatforms>
);
