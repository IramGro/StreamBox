// STREAMBOX - Proxy helpers
//
// The Xtream provider is served over plain HTTP. When the app runs on HTTPS
// (Vercel, iPhone/iPad), the browser blocks those requests as Mixed Content.
// On HTTPS we route provider requests through the Cloudflare Worker; on
// localhost (HTTP) everything stays direct so syncing does not use the worker.

const DEFAULT_PROXY = 'https://red-union-de3c.mxqventas.workers.dev';
const XTREAM_PROXY = (import.meta.env.VITE_XTREAM_PROXY_URL || DEFAULT_PROXY).trim().replace(/\/+$/, '');
const MEDIA_PROXY = ((import.meta.env.VITE_MKV_PROXY_URL || '').trim() || XTREAM_PROXY).replace(/\/+$/, '');

function isHttpsPage(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'https:';
}

function isHttpUrl(url: string): boolean {
  return /^http:\/\//i.test(url);
}

function buildProxyUrl(base: string, url: string): string {
  return `${base}?url=${encodeURIComponent(url)}`;
}

/** Proxies Xtream API/EPG requests when the page is served over HTTPS. */
export function proxyXtreamUrl(url: string): string {
  if (!isHttpsPage() || !isHttpUrl(url) || !XTREAM_PROXY) return url;
  return buildProxyUrl(XTREAM_PROXY, url);
}

/** Proxies video/HLS requests when the page is served over HTTPS. */
export function proxyMediaUrl(url: string): string {
  if (!isHttpsPage() || !isHttpUrl(url) || !MEDIA_PROXY) return url;
  return buildProxyUrl(MEDIA_PROXY, url);
}

/**
 * Proxies a media URL through the worker even on HTTP pages.
 * Used as a retry when a direct request is blocked (CORS) or redirects fail.
 */
export function proxyMediaUrlFallback(url: string): string | null {
  if (!isHttpUrl(url) || !MEDIA_PROXY) return null;
  return buildProxyUrl(MEDIA_PROXY, url);
}

/** fetch() with a timeout that also works on older iOS Safari versions. */
export function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return fetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}
