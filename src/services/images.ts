// Article images come from the publishers' own servers, often at full size (1-3 MB). Many image CDNs serve a
// smaller rendition when the URL asks for one; smallerImageUrl rewrites only URL shapes checked against the real
// servers (December 2026) and leaves everything else as it is.

/** Feeds sometimes carry HTML-escaped ampersands in image URLs; `&#038;` then starts a fragment and drops the size */
const unescapeAmpersands = (url: string): string => url.replace(/&(?:#0*38|amp);/gi, '&');

type Query = { base: string; params: [string, string][]; hash: string };

// The query is edited as text so the publisher's own encoding of other parameters stays exactly as it was
function splitQuery(url: string): Query {
  const hashAt = url.indexOf('#');
  const hash = hashAt >= 0 ? url.slice(hashAt) : '';
  const rest = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const qAt = rest.indexOf('?');
  if (qAt < 0) return { base: rest, params: [], hash };
  const params = rest.slice(qAt + 1).split('&').filter(Boolean).map((p): [string, string] => {
    const eq = p.indexOf('=');
    return eq < 0 ? [p, ''] : [p.slice(0, eq), p.slice(eq + 1)];
  });
  return { base: rest.slice(0, qAt), params, hash };
}

function joinQuery({ base, params, hash }: Query): string {
  const query = params.map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join('&');
  return `${base}${query ? `?${query}` : ''}${hash}`;
}

const getParam = (q: Query, name: string): string | undefined => q.params.find(([k]) => k === name)?.[1];

/** Sets a numeric width parameter to the target unless the URL already asks for one no larger */
function capWidthParam(q: Query, name: string, target: number): Query {
  const current = Number(getParam(q, name));
  if (Number.isFinite(current) && current > 0 && current <= target) return q;
  const params = q.params.filter(([k]) => k !== name);
  const at = q.params.findIndex(([k]) => k === name);
  if (at >= 0) params.splice(at, 0, [name, String(target)]);
  else params.push([name, String(target)]);
  return { ...q, params };
}

const withParams = (url: string, edit: (q: Query) => Query): string => joinQuery(edit(splitQuery(url)));

// WordPress VIP: `w` on wp-content uploads
const VIP_HOSTS = new Set([
  'platform.theverge.com', '9to5mac.com', '9to5google.com', '9to5toys.com', 'electrek.co', 'dronedj.com', 'www.malwarebytes.com',
]);
// Foundry (IDG) sites: their own feeds use `quality=50&strip=all`; `w` works with those
const FOUNDRY_HOSTS = new Set(['www.csoonline.com', 'www.macworld.com']);
const FEBER_SIZES = [320, 480, 640, 800, 980];

type Rule = (url: string, parsed: URL, target: number) => string | null;

const RULES: Rule[] = [
  (url, u, w) => (VIP_HOSTS.has(u.hostname) && u.pathname.includes('/wp-content/uploads/') ? withParams(url, (q) => capWidthParam(q, 'w', w)) : null),
  (url, u, w) => {
    if (!FOUNDRY_HOSTS.has(u.hostname) || !u.pathname.startsWith('/wp-content/uploads/')) return null;
    return withParams(url, (q) => {
      const withQuality = getParam(q, 'quality') === undefined ? { ...q, params: [...q.params, ['quality', '50'], ['strip', 'all']] as [string, string][] } : q;
      return capWidthParam(withQuality, 'w', w);
    });
  },
  // Jetpack Photon: an existing small `resize=W,H` is kept, a larger one is replaced by `w`
  (url, u, w) => {
    if (!/^i[0-3]\.wp\.com$/.test(u.hostname)) return null;
    return withParams(url, (q) => {
      const resize = getParam(q, 'resize');
      const resizeWidth = resize ? Number(decodeURIComponent(resize).split(',')[0]) : NaN;
      if (Number.isFinite(resizeWidth) && resizeWidth > 0 && resizeWidth <= w) return q;
      return capWidthParam({ ...q, params: q.params.filter(([k]) => k !== 'resize' && k !== 'fit') }, 'w', w);
    });
  },
  // Valnet (How-To Geek, XDA, MakeUseOf, Android Police): static0.<site>images.com/wordpress/wp-content/...
  (url, u, w) => (/^static\d*\.[a-z0-9-]+images\.com$/.test(u.hostname) && u.pathname.startsWith('/wordpress/wp-content/')
    ? withParams(url, (q) => capWidthParam(q, 'w', w)) : null),
  // Future plc: <id>-<width>-<quality>.<ext>
  (_url, u, w) => {
    if (u.hostname !== 'cdn.mos.cms.futurecdn.net') return null;
    const m = u.pathname.match(/^(\/[A-Za-z0-9]+)-(\d+)-(\d+)(\.(?:jpe?g|png|webp))$/i);
    if (!m || Number(m[2]) <= w) return null;
    return `${u.origin}${m[1]}-${w}-${m[3]}${m[4]}${u.search}`;
  },
  // Feber: <id>_<width>.jpg in a fixed set of widths
  (_url, u, w) => {
    if (u.hostname !== 'img.feber.se') return null;
    const m = u.pathname.match(/^(.*_)(\d+)(\.jpe?g)$/i);
    if (!m) return null;
    const size = FEBER_SIZES.find((s) => s >= w);
    if (!size || size >= Number(m[2])) return null;
    return `${u.origin}${m[1]}${size}${m[3]}${u.search}`;
  },
  (url, u, w) => (u.hostname === 'image.theregister.com' ? withParams(url, (q) => capWidthParam(q, 'width', w)) : null),
  (url, u, w) => ((u.hostname === 'images.contentstack.io' || /^[a-z]+-images\.contentstack\.com$/.test(u.hostname)) && u.pathname.startsWith('/v3/assets/')
    ? withParams(url, (q) => capWidthParam(q, 'width', w)) : null),
  (url, u, w) => (u.hostname === 'cdn.builder.io' && u.pathname.startsWith('/api/v1/image/') ? withParams(url, (q) => capWidthParam(q, 'width', w)) : null),
  // Recorded Future (Adobe Edge Delivery): only when the URL already carries a width
  (url, u, w) => (u.hostname === 'www.recordedfuture.com' && u.searchParams.has('width') ? withParams(url, (q) => capWidthParam(q, 'width', w)) : null),
  (url, u, w) => (u.hostname === 'www.datocms-assets.com' ? withParams(url, (q) => capWidthParam(q, 'w', w)) : null),
  // Blogger: a plain s<N> or w<N> size segment just before the file name
  (_url, u, w) => {
    if (u.hostname !== 'blogger.googleusercontent.com') return null;
    const m = u.pathname.match(/^(.*\/)([sw])(\d+)(\/[^/]+)$/);
    if (!m || Number(m[3]) <= w) return null;
    return `${u.origin}${m[1]}w${w}${m[4]}${u.search}`;
  },
  // Condé Nast (Wired): master/pass is the original; master/w_<N>,c_limit a rendition at most N wide
  (_url, u, w) => (u.hostname === 'media.wired.com' && u.pathname.includes('/master/pass/')
    ? `${u.origin}${u.pathname.replace('/master/pass/', `/master/w_${w},c_limit/`)}${u.search}` : null),
  // Ghost(Pro): content/images/size/w<N>/...
  (_url, u, w) => (u.hostname === 'storage.ghost.io' && u.pathname.includes('/content/images/') && !u.pathname.includes('/content/images/size/')
    ? `${u.origin}${u.pathname.replace('/content/images/', `/content/images/size/w${w}/`)}${u.search}` : null),
];

/**
 * A URL for a smaller rendition of an article image, at most `targetWidth` pixels wide, where the image's host is
 * known to support one. Any other URL comes back unchanged (apart from HTML-escaped ampersands, which are undone).
 */
export function smallerImageUrl(url: string, targetWidth: number): string {
  if (!url || !/^https?:\/\//i.test(url)) return url;
  const fixed = unescapeAmpersands(url);
  let parsed: URL;
  try {
    parsed = new URL(fixed);
  } catch {
    return url;
  }
  const width = Math.max(1, Math.round(targetWidth));
  for (const rule of RULES) {
    const out = rule(fixed, parsed, width);
    if (out !== null) return out;
  }
  return fixed;
}

/** Whether loading this URL would contact a server other than the app's own (unparseable URLs count as remote) */
export function isRemoteUrl(url: string, origin: string): boolean {
  if (/^(data|blob):/i.test(url)) return false;
  try {
    return new URL(url, origin).origin !== new URL(origin).origin;
  } catch {
    return true;
  }
}

/** The image URL to put on the page: a smaller rendition, or undefined when there is none or remote images are off */
export function displayImageUrl(url: string | undefined, targetWidth: number, noRemoteImages: boolean, origin: string): string | undefined {
  if (!url) return undefined;
  if (noRemoteImages && isRemoteUrl(url, origin)) return undefined;
  return smallerImageUrl(url, targetWidth);
}

/** Image widths (CSS px, with room for 2x screens) for the places article images appear */
export const IMAGE_WIDTH = { thumb: 320, card: 640, wide: 800, hero: 1200 } as const;
