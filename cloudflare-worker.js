// ============================================================================
// STREAMBOX - Cloudflare Worker Proxy (CORS + Range + HLS)
// ============================================================================
//
// Why: the Xtream provider only serves plain HTTP. When STREAMBOX runs on
// HTTPS (Vercel / iPhone / iPad), browsers block those requests as Mixed
// Content. This worker forwards them over HTTPS and adds CORS headers.
//
// It also:
//  - follows redirects, rewriting public-IP hosts to <ip>.nip.io because
//    Cloudflare Workers cannot fetch bare IP addresses (Cloudflare 1003)
//  - rewrites .m3u8 playlists so every segment/key also goes through here
//    (needed for live TV on Safari/iOS and for HLS.js on desktop)
//
// Deploy at https://workers.cloudflare.com/ and set both Vercel variables:
//   VITE_XTREAM_PROXY_URL = https://<worker>.workers.dev
//   VITE_MKV_PROXY_URL    = https://<worker>.workers.dev
// ============================================================================

const MAX_REDIRECTS = 5;
const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function isPublicIpv4(host) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  const parts = host.split('.').map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return false;
  if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return false;
  if (parts[0] === 169 && parts[1] === 254) return false;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
  if (parts[0] === 192 && parts[1] === 168) return false;
  if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return false;
  return true;
}

function ipHostToNip(host) {
  return isPublicIpv4(host) ? host.replace(/\./g, '-') + '.nip.io' : host;
}

function rewriteIpHost(urlString) {
  try {
    const url = new URL(urlString);
    const nipHost = ipHostToNip(url.hostname);
    if (nipHost !== url.hostname) {
      url.hostname = nipHost;
      return url.toString();
    }
  } catch {
    // Keep the original URL if it cannot be parsed.
  }
  return urlString;
}

async function fetchFollowingRedirects(target, headers, redirects = 0) {
  const response = await fetch(target, { headers, redirect: 'manual' });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    if (location && redirects < MAX_REDIRECTS) {
      const next = rewriteIpHost(new URL(location, target).toString());
      return fetchFollowingRedirects(next, headers, redirects + 1);
    }
  }

  return response;
}

function isPlaylistResponse(response, requestUrl) {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('mpegurl')) return true;
  if (contentType.startsWith('video/')) return false;
  if (contentType.includes('text/html') || contentType.includes('application/json')) return false;

  try {
    return new URL(response.url || requestUrl).pathname.toLowerCase().endsWith('.m3u8');
  } catch {
    return false;
  }
}

function rewritePlaylist(text, baseUrl, workerOrigin) {
  const proxyUri = (uri) => {
    try {
      const absolute = rewriteIpHost(new URL(uri, baseUrl).toString());
      return `${workerOrigin}/?url=${encodeURIComponent(absolute)}`;
    } catch {
      return uri;
    }
  };

  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="${proxyUri(uri)}"`);
      }
      return proxyUri(trimmed);
    })
    .join('\n');
}

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, User-Agent, Accept, Accept-Language, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges, Content-Type',
    'Access-Control-Max-Age': '86400',
    ...extra,
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json' }),
  });
}

export default {
  async fetch(request) {
    const requestUrl = new URL(request.url);
    const target = requestUrl.searchParams.get('url');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (!target) {
      if (requestUrl.pathname === '/health') {
        return jsonResponse({ ok: true, service: 'streambox-proxy' });
      }
      return jsonResponse({ error: 'Missing url parameter' }, 400);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders() });
    }

    let targetUrl;
    try {
      targetUrl = new URL(target);
    } catch {
      return jsonResponse({ error: 'Invalid url parameter' }, 400);
    }

    if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
      return jsonResponse({ error: 'Unsupported protocol' }, 400);
    }

    const headers = {};
    for (const name of ['range', 'user-agent', 'accept', 'accept-language']) {
      const value = request.headers.get(name);
      if (value) headers[name] = value;
    }
    if (!headers['user-agent']) headers['user-agent'] = DEFAULT_UA;

    try {
      const response = await fetchFollowingRedirects(targetUrl.toString(), headers);

      if (request.method !== 'HEAD' && isPlaylistResponse(response, targetUrl.toString())) {
        const playlist = await response.text();
        if (playlist.trimStart().startsWith('#EXTM3U')) {
          const rewritten = rewritePlaylist(
            playlist,
            response.url || targetUrl.toString(),
            requestUrl.origin
          );
          return new Response(rewritten, {
            status: 200,
            headers: corsHeaders({
              'Content-Type': 'application/vnd.apple.mpegurl',
              'Cache-Control': 'no-store',
            }),
          });
        }

        // The server advertised a playlist but returned something else.
        return new Response(playlist, {
          status: response.status,
          headers: corsHeaders({
            'Content-Type': response.headers.get('content-type') || 'text/plain',
          }),
        });
      }

      const responseHeaders = corsHeaders({
        'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
        'Accept-Ranges': response.headers.get('accept-ranges') || 'bytes',
      });

      const contentRange = response.headers.get('content-range');
      if (contentRange) responseHeaders['Content-Range'] = contentRange;

      const contentLength = response.headers.get('content-length');
      if (contentLength) responseHeaders['Content-Length'] = contentLength;

      const cacheControl = response.headers.get('cache-control');
      if (cacheControl) responseHeaders['Cache-Control'] = cacheControl;

      return new Response(request.method === 'HEAD' ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (err) {
      return jsonResponse({ error: String((err && err.message) || err) }, 502);
    }
  },
};
