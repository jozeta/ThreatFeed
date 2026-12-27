/** How each saved device stands on security updates, for the briefing. Devices are private: never shown on TV. */
import type { MyDevice } from '../types';
import type { PlatformData } from '../types/signals';
import { checkAndroid, checkApple, compareAppleVersions, isPixelLabel } from './deviceCheck';

export type DeviceTone = 'urgent' | 'behind' | 'ok' | 'unknown';

export interface DeviceLine {
  id: string;
  label: string;
  text: string; // the whole line, label included
  tone: DeviceTone;
}

const OS_NAME: Record<MyDevice['platform'], string> = { ios: 'iOS', macos: 'macOS', android: 'Android' };

interface Standing {
  tone: DeviceTone;
  unsupported?: boolean; // no releases for the device's major version in the data
  noData?: string; // the OS the data has no releases for at all
  exploited: number;
  fixedIn: string; // the newest release (or patch level) that fixes a missing exploited CVE
  missing: number; // CVEs fixed since
  latest?: string;
}

function standing(d: MyDevice, data: PlatformData, kevIds: ReadonlySet<string>): Standing {
  const none = { exploited: 0, fixedIn: '', missing: 0 };
  if (d.platform === 'android') {
    const r = checkAndroid(data.android, d.version, kevIds, isPixelLabel(d.label));
    // Without any bulletin to compare with, "up to date" would be a guess
    if (r.status === 'invalid' || !r.latestSpl) return { ...none, tone: 'unknown' };
    return {
      tone: r.exploited.length ? 'urgent' : r.status === 'behind' ? 'behind' : 'ok',
      exploited: r.exploited.length,
      fixedIn: r.exploited.reduce((max, c) => (c.spl > max ? c.spl : max), ''),
      missing: r.totalCves,
      latest: r.latestSpl,
    };
  }
  const r = checkApple(data.apple, d.platform, d.version, kevIds);
  if (r.status === 'invalid') return { ...none, tone: 'unknown' };
  if (r.status === 'no-data') return { ...none, tone: 'unknown', noData: OS_NAME[d.platform] };
  if (r.status === 'unknown-line') return { ...none, tone: 'behind', unsupported: true };
  return {
    tone: r.exploited.length ? 'urgent' : r.status === 'behind' ? 'behind' : 'ok',
    exploited: r.exploited.length,
    fixedIn: r.exploited.reduce((max, x) => (!max || compareAppleVersions(x.fixedIn, max) > 0 ? x.fixedIn : max), ''),
    missing: r.totalCves,
    latest: r.latestInLine?.version,
  };
}

function describeStanding(s: Standing): string {
  if (s.noData) return `no release data for ${s.noData}`;
  if (s.unsupported) return 'no security updates for this version in 2 years: likely unsupported';
  if (s.tone === 'urgent') return `${s.exploited} exploited CVE${s.exploited === 1 ? '' : 's'} fixed in ${s.fixedIn}: update`;
  if (s.tone === 'behind' && !s.missing) return `update available (${s.latest})`;
  if (s.tone === 'behind') return `${s.missing} security fix${s.missing === 1 ? '' : 'es'} missing (latest ${s.latest})`;
  return s.tone === 'ok' ? 'up to date ✓' : 'version not recognised';
}

/** Shown with the device lines when they were worked out without the KEV catalog */
export const DEVICES_KEV_CAVEAT = 'KEV not loaded: exploited counts may be low';

/** One line per saved device; empty until the platform data has loaded */
export function deviceBriefingLines(devices: readonly MyDevice[], platforms: PlatformData | null, kevIds: ReadonlySet<string>): DeviceLine[] {
  if (!platforms) return [];
  return devices.map(d => {
    const s = standing(d, platforms, kevIds);
    return { id: d.id, label: d.label, tone: s.tone, text: `${d.label} · ${OS_NAME[d.platform]} ${d.version} — ${describeStanding(s)}` };
  });
}
