import React, { useMemo, useState } from 'react';
import { CheckCircle2, MonitorSmartphone, Trash2 } from 'lucide-react';
import type { CveTriage, MyDevice } from '../../types';
import { activeTriage } from '../../services/triage';
import { TriageChip } from './TriageChip';
import type { PlatformData } from '../../types/signals';
import { useSettings } from '../../context/SettingsContext';
import { checkAndroid, checkApple, DevicePlatform, isPixelLabel, MAX_DEVICES, normalizeDeviceVersion, PLATFORM_LABEL } from '../../services/deviceCheck';
import { deviceEol, osEol } from '../../services/eolStatus';
import { SectionTitle, selectClass } from '../incidents/shared';
import { AppleExploitedBadge, Credits, EolChip, KevBadge, PlatformCveChip } from './platformShared';
import { SeverityPill } from './shared';

const OS_NAME: Record<'ios' | 'macos', 'iOS' | 'macOS'> = { ios: 'iOS', macos: 'macOS' };
const SHOWN_CVES = 30;
const inputClass = 'bg-theme-card border border-theme-border rounded px-2 py-2 text-xs font-mono text-theme-text focus:outline-none focus:border-theme-accent min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 sm:[@media(pointer:fine)]:py-1.5';
const buttonClass = 'press px-3 py-2 rounded border text-xs font-mono font-bold min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 sm:[@media(pointer:fine)]:py-1.5';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

const StatusLine: React.FC<{ ok: boolean; children: React.ReactNode }> = ({ ok, children }) => (
  <p className={`flex items-start gap-1.5 text-sm font-serif ${ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-theme-text'}`}>
    {ok && <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />}
    <span>{children}</span>
  </p>
);

type TriageMap = Record<string, CveTriage>;
const NO_TRIAGE: TriageMap = {};

const More: React.FC<{ n: number }> = ({ n }) => (n > 0 ? <li className="self-center text-xs font-mono text-theme-text-muted">+{n} more</li> : null);

/** The result of the check for one device */
export const DeviceResult: React.FC<{ platform: DevicePlatform; label: string; version: string; data: PlatformData; kevIds: ReadonlySet<string>; kevLoaded?: boolean; triage?: TriageMap; onOpenCve: (cve: string) => void }> = ({ platform, label, version, data, kevIds, kevLoaded = true, triage = NO_TRIAGE, onOpenCve }) => {
  if (platform === 'android') return <AndroidResult label={label} version={version} data={data} kevIds={kevIds} kevLoaded={kevLoaded} triage={triage} onOpenCve={onOpenCve} />;
  return <AppleResult platform={platform} version={version} data={data} kevIds={kevIds} kevLoaded={kevLoaded} triage={triage} onOpenCve={onOpenCve} />;
};

const KevNotLoaded: React.FC = () => (
  <p className="text-[11px] font-mono text-theme-text-muted">CISA KEV not loaded yet, so only Apple's own exploited notes are counted.</p>
);

const AppleResult: React.FC<{ platform: 'ios' | 'macos'; version: string; data: PlatformData; kevIds: ReadonlySet<string>; kevLoaded: boolean; triage: TriageMap; onOpenCve: (cve: string) => void }> = ({ platform, version, data, kevIds, kevLoaded, triage, onOpenCve }) => {
  const r = useMemo(() => checkApple(data.apple, platform, version, kevIds), [data.apple, platform, version, kevIds]);
  const os = OS_NAME[platform];
  const line = version.trim().replace(/^[a-z]+\s+/i, '').split('.')[0];
  if (r.status === 'invalid') return <p className="text-xs font-mono text-theme-text-muted">Enter a version like 26.7.2 ({platform === 'ios' ? 'Settings → General → About' : 'Apple menu → About This Mac'}).</p>;
  if (r.status === 'no-data') return <p className="text-xs font-mono text-theme-text-muted">No release data for {os}.</p>;
  const newer = r.newerMajor && (
    <p className="text-xs font-serif text-theme-text-muted">
      Apple fully protects only the newest major version: {r.newerMajor.name} is out. Older versions get some, not all, of its fixes.
    </p>
  );
  const lineEol = osEol(data.eol, os, version);
  const eolNote = lineEol?.eol && (
    <p className="text-xs font-serif text-amber-700 dark:text-amber-400">
      {lineEol.label} no longer gets security updates{lineEol.eolDate ? ` (since ${lineEol.eolDate})` : ''}: move to a newer major version to get fixes.
    </p>
  );
  if (r.status === 'unknown-line') {
    return (
      <div className="space-y-2">
        <StatusLine ok={false}>No {os} {line} security releases in the last 24 months of data: this version most likely no longer gets security updates.</StatusLine>
        {eolNote}
        {newer}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {r.status === 'up-to-date' ? (
        <StatusLine ok>Up to date{r.latestInLine ? ` with ${r.latestInLine.name}` : ''}.</StatusLine>
      ) : (
        <StatusLine ok={false}>
          <strong>{r.missing.length} security update{r.missing.length === 1 ? '' : 's'} behind</strong>, {r.totalCves} CVE{r.totalCves === 1 ? '' : 's'} fixed since.
          {r.latestInLine && <> Update to <strong>{r.latestInLine.name}</strong>.</>}
        </StatusLine>
      )}
      {r.exploited.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-mono font-bold uppercase text-rose-600 dark:text-rose-400">Exploited and missing ({r.exploited.length})</p>
          <ul className="flex flex-wrap gap-2">
            {r.exploited.slice(0, SHOWN_CVES).map((x) => (
              <PlatformCveChip key={x.cve} cve={x.cve} onOpenCve={onOpenCve} note={`fixed in ${x.fixedIn}`} strong>
                {x.apple && <AppleExploitedBadge />}{x.kev && <KevBadge />}<TriageChip triage={activeTriage(triage, x.cve)} />
              </PlatformCveChip>
            ))}
            <More n={r.exploited.length - SHOWN_CVES} />
          </ul>
        </div>
      )}
      {!kevLoaded && r.status === 'behind' && <KevNotLoaded />}
      {eolNote}
      {newer}
    </div>
  );
};

const AndroidResult: React.FC<{ label: string; version: string; data: PlatformData; kevIds: ReadonlySet<string>; kevLoaded: boolean; triage: TriageMap; onOpenCve: (cve: string) => void }> = ({ label, version, data, kevIds, kevLoaded, triage, onOpenCve }) => {
  const pixel = isPixelLabel(label);
  const r = useMemo(() => checkAndroid(data.android, version, kevIds, pixel), [data.android, version, kevIds, pixel]);
  if (r.status === 'invalid') return <p className="text-xs font-mono text-theme-text-muted">Enter the security patch level as YYYY-MM-DD or YYYY-MM (Settings → About phone → Android version).</p>;
  return (
    <div className="space-y-3">
      {r.status === 'up-to-date' ? (
        <StatusLine ok>Up to date with the newest patch level in the data{r.latestSpl ? ` (${r.latestSpl})` : ''}.</StatusLine>
      ) : (
        <StatusLine ok={false}>
          <strong>{r.totalCves} CVE{r.totalCves === 1 ? '' : 's'} fixed since</strong> over {r.missing.length} month{r.missing.length === 1 ? '' : 's'}: {r.critical.length} Critical, {kevLoaded ? `${r.exploited.length} in CISA KEV` : 'CISA KEV not loaded'}.
          {r.latestSpl && <> The newest patch level is <strong>{r.latestSpl}</strong>.</>}
        </StatusLine>
      )}
      {r.exploited.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-mono font-bold uppercase text-rose-600 dark:text-rose-400">In CISA KEV and missing ({r.exploited.length})</p>
          <ul className="flex flex-wrap gap-2">
            {r.exploited.slice(0, SHOWN_CVES).map((c) => (
              <PlatformCveChip key={c.id} cve={c.id} onOpenCve={onOpenCve} note={`fixed in ${c.spl}`} strong><KevBadge /><TriageChip triage={activeTriage(triage, c.id)} /></PlatformCveChip>
            ))}
            <More n={r.exploited.length - SHOWN_CVES} />
          </ul>
        </div>
      )}
      {r.critical.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-mono font-bold uppercase text-theme-text-muted">Critical and missing ({r.critical.length})</p>
          <ul className="flex flex-wrap gap-2">
            {r.critical.slice(0, SHOWN_CVES).map((c) => (
              <PlatformCveChip key={c.id} cve={c.id} onOpenCve={onOpenCve} note={`fixed in ${c.spl}`}><SeverityPill severity="critical" /></PlatformCveChip>
            ))}
            <More n={r.critical.length - SHOWN_CVES} />
          </ul>
        </div>
      )}
      <p className="text-[11px] font-mono text-theme-text-muted">
        {pixel ? 'Includes the Pixel Update Bulletin (the name says Pixel). ' : 'Android Security Bulletin only; name the device "Pixel …" to include the Pixel bulletin. '}
        Phone makers' own bulletins (Samsung and others) can add fixes the patch level doesn't capture. Exploited here means listed in CISA KEV.
      </p>
    </div>
  );
};

/** Support badges for a device: its OS line (Apple) and the device itself, when endoflife.date knows them */
const DeviceEol: React.FC<{ device: MyDevice; data: PlatformData }> = ({ device, data }) => {
  const { os, device: hw } = deviceEol(data.eol, device);
  return (
    <>
      {os && <span className="inline-flex items-center gap-1 text-[10px] font-mono text-theme-text-muted">{os.label} <EolChip entry={os} /></span>}
      {hw && <span className="inline-flex items-center gap-1 text-[10px] font-mono text-theme-text-muted">{hw.label} <EolChip entry={hw} /></span>}
    </>
  );
};

/** "Is my device patched?": a quick check, and devices saved on this device only */
export const MyDevicesTab: React.FC<{ data: PlatformData; kevIds: ReadonlySet<string>; kevLoaded?: boolean; onOpenCve: (cve: string) => void }> = ({ data, kevIds, kevLoaded = true, onOpenCve }) => {
  const { settings, updateSettings } = useSettings();
  const devices = settings.myDevices;
  const [platform, setPlatform] = useState<DevicePlatform>('ios');
  const [label, setLabel] = useState('');
  const [version, setVersion] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editVersion, setEditVersion] = useState('');

  const normalized = version.trim() ? normalizeDeviceVersion(platform, version) : null;
  const canSave = !!normalized && devices.length < MAX_DEVICES;
  const save = () => {
    if (!normalized || devices.length >= MAX_DEVICES) return;
    updateSettings({ myDevices: [...devices, { id: newId(), platform, label: label.trim().slice(0, 60) || PLATFORM_LABEL[platform], version: normalized }] });
    setLabel('');
    setVersion('');
  };
  const remove = (id: string) => updateSettings({ myDevices: devices.filter((d) => d.id !== id) });
  const saveVersion = (d: MyDevice) => {
    const v = normalizeDeviceVersion(d.platform, editVersion);
    if (!v) return;
    updateSettings({ myDevices: devices.map((x) => (x.id === d.id ? { ...x, version: v } : x)) });
    setEditing(null);
  };
  const previewEol = platform !== 'android' && normalized ? osEol(data.eol, OS_NAME[platform], normalized) : undefined;

  return (
    <div className="space-y-6">
      <div>
        <span className="flex items-center gap-1.5 font-serif text-lg font-extrabold text-theme-text"><MonitorSmartphone className="w-5 h-5" /> Is my device patched?</span>
        <p className="mt-1 text-xs font-serif text-theme-text-muted">
          Enter an Apple OS version or an Android security patch level to see the exploited and Critical fixes released after it.
          The check runs in this browser; saved devices stay on this device (they are in backups, not in Gist sync).
        </p>
      </div>

      <form className="p-4 rounded-lg bg-theme-surface border border-theme-border" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="flex flex-wrap items-center gap-2">
          <select value={platform} onChange={(e) => setPlatform(e.target.value as DevicePlatform)} className={`${selectClass} min-h-[44px] sm:[@media(pointer:fine)]:min-h-0`} aria-label="Platform">
            <option value="ios">iPhone / iPad (iOS, iPadOS)</option>
            <option value="macos">Mac (macOS)</option>
            <option value="android">Android</option>
          </select>
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder={platform === 'android' ? 'Patch level, e.g. 2026-11-05' : 'Version, e.g. 26.7.2'}
            aria-label={platform === 'android' ? 'Security patch level' : 'OS version'}
            maxLength={32}
            className={`${inputClass} w-48`}
          />
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name (optional), e.g. Pixel 9" aria-label="Device name" maxLength={60} className={`${inputClass} w-48`} />
          <button type="submit" disabled={!canSave} className={`${buttonClass} ${canSave ? 'bg-theme-accent text-on-accent border-theme-accent' : 'bg-theme-surface border-theme-border text-theme-text-muted cursor-not-allowed'}`}>
            Save device
          </button>
          {devices.length >= MAX_DEVICES && <span className="text-[11px] font-mono text-theme-text-muted">{MAX_DEVICES} devices at most</span>}
        </div>
      </form>
      <div className="-mt-3 space-y-3">
        {previewEol && <p className="text-[11px] font-mono text-theme-text-muted flex items-center gap-1.5">{previewEol.label} <EolChip entry={previewEol} /></p>}
        {version.trim() && <DeviceResult platform={platform} label={label} version={version} data={data} kevIds={kevIds} kevLoaded={kevLoaded} triage={settings.cveTriage} onOpenCve={onOpenCve} />}
      </div>

      <div>
        <SectionTitle>My devices ({devices.length})</SectionTitle>
        {devices.length === 0 && <p className="text-xs font-serif italic text-theme-text-muted">No saved devices. Check a version above and save it to see its status here each time.</p>}
        <ul className="space-y-3">
          {devices.map((d) => (
            <li key={d.id} className="p-4 rounded-lg bg-theme-surface border border-theme-border space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-serif text-base font-bold text-theme-text break-words min-w-0">{d.label}</span>
                <span className="text-xs font-mono text-theme-text-muted">{PLATFORM_LABEL[d.platform]} · {d.platform === 'android' ? `patch level ${d.version}` : `${OS_NAME[d.platform]} ${d.version}`}</span>
                <DeviceEol device={d} data={data} />
                <span className="ml-auto flex items-center gap-1">
                  <button onClick={() => { setEditing(editing === d.id ? null : d.id); setEditVersion(d.version); }} className={`${buttonClass} border-theme-border text-theme-text-muted hover:text-theme-text`}>
                    {d.platform === 'android' ? 'Update patch level' : 'Update version'}
                  </button>
                  <button onClick={() => remove(d.id)} aria-label={`Remove ${d.label}`} title="Remove" className={`${buttonClass} border-theme-border text-theme-text-muted hover:text-rose-500`}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              </div>
              {editing === d.id && (
                <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); saveVersion(d); }}>
                  <input value={editVersion} onChange={(e) => setEditVersion(e.target.value)} aria-label="New version" maxLength={32} className={`${inputClass} w-48`} autoFocus />
                  <button type="submit" disabled={!normalizeDeviceVersion(d.platform, editVersion)} className={`${buttonClass} bg-theme-accent text-on-accent border-theme-accent disabled:opacity-50`}>Save</button>
                </form>
              )}
              <DeviceResult platform={d.platform} label={d.label} version={d.version} data={data} kevIds={kevIds} kevLoaded={kevLoaded} triage={settings.cveTriage} onOpenCve={onOpenCve} />
            </li>
          ))}
        </ul>
      </div>

      <Credits items={['sofa', 'osv', 'eol']} updated={data.generatedAt} />
    </div>
  );
};
