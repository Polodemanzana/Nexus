const TRACKING_PARAMS = /^(utm_|fbclid|gclid|mc_cid|mc_eid|ref|ref_src|igshid)/i;

/** Canonical form used for duplicate detection of saved resources. */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return trimmed.toLowerCase();
  }
  url.hash = '';
  // http and https point at the same resource for duplicate detection.
  url.protocol = 'https:';
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
  const params = Array.from(url.searchParams.entries())
    .filter(([key]) => !TRACKING_PARAMS.test(key))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [key, value] of params) url.searchParams.append(key, value);
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) path = '/';
  const query = url.searchParams.toString();
  return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}${path}${query ? `?${query}` : ''}`;
}

export function isValidUrl(input: string): boolean {
  const value = input.trim();
  if (!value) return false;
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function ensureProtocol(input: string): string {
  const value = input.trim();
  if (!value) return '';
  return /^[a-z]+:\/\//i.test(value) ? value : `https://${value}`;
}
