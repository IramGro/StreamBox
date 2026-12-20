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

import { connect } from 'cloudflare:sockets';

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

const FALLBACK_UAS = [
  'VLC/3.0.20 LibVLC/3.0.20',
  'IPTVSmartersPro',
];

async function fetchFollowingRedirects(target, headers, redirects = 0, method = 'GET') {
  let response = await fetch(target, { headers, redirect: 'manual', method });

  // If upstream returns 403 on the initial request, retry with IPTV player User-Agents
  if (response.status === 403 && redirects === 0) {
    for (const ua of FALLBACK_UAS) {
      const retryHeaders = { ...headers, 'user-agent': ua };
      const retryRes = await fetch(target, { headers: retryHeaders, redirect: 'manual', method });
      if (retryRes.status !== 403) {
        response = retryRes;
        headers = retryHeaders;
        break;
      }
    }
  }

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    if (location && redirects < MAX_REDIRECTS) {
      const next = rewriteIpHost(new URL(location, target).toString());
      return fetchFollowingRedirects(next, headers, redirects + 1, method);
    }
  }

  return response;
}

// Cache of MP4 faststart checks so repeated seeks to the end do not re-probe.
const MOOV_AT_FRONT_CACHE = new Map();
const MOOV_CACHE_TTL = 10 * 60 * 1000;

// True when an MP4 has its `moov` atom before `mdat` (faststart). Only then
// is it safe to answer Chromium's tail probe without real bytes: the browser
// can find all metadata at the front. For non-faststart files the tail probe
// must be proxied or playback cannot start.
async function isFaststartMp4(target, contentType) {
  const type = (contentType || '').toLowerCase();
  const looksMp4 = type.includes('mp4') || /\.mp4(\?|$)/i.test(target);
  if (!looksMp4) return false;

  const cached = MOOV_AT_FRONT_CACHE.get(target);
  if (cached && Date.now() - cached.at < MOOV_CACHE_TTL) return cached.value;

  try {
    const res = await fetchFollowingRedirects(target, {
      'user-agent': DEFAULT_UA,
      range: 'bytes=0-65535',
    });
    if (res.status !== 200 && res.status !== 206) return false;
    const buf = new Uint8Array(await res.arrayBuffer());
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let offset = 0;
    let found = false;
    while (offset + 8 <= buf.length) {
      let size = view.getUint32(offset);
      const name = String.fromCharCode(buf[offset + 4], buf[offset + 5], buf[offset + 6], buf[offset + 7]);
      let header = 8;
      if (size === 1) {
        if (offset + 16 > buf.length) break;
        size = view.getUint32(offset + 8) * 2 ** 32 + view.getUint32(offset + 12);
        header = 16;
      } else if (size === 0) {
        size = buf.length - offset;
      }
      if (name === 'moov') { found = true; break; }
      if (name === 'mdat') { found = false; break; }
      if (size < header) break;
      offset += size;
    }
    MOOV_AT_FRONT_CACHE.set(target, { value: found, at: Date.now() });
    return found;
  } catch {
    return false;
  }
}

// Returns the total size and content type of a media file. Uses HEAD first
// (cheap) and falls back to a one-byte range request for servers that do not
// implement HEAD correctly.
async function getMediaInfo(target) {
  const head = await fetchFollowingRedirects(target, { 'user-agent': DEFAULT_UA }, 0, 'HEAD');
  const headLength = head.headers.get('content-length');
  if (head.ok && headLength) {
    return {
      total: Number(headLength),
      contentType: head.headers.get('content-type') || 'application/octet-stream',
    };
  }

  const probe = await fetchFollowingRedirects(
    target,
    { 'user-agent': DEFAULT_UA, range: 'bytes=0-0' },
    0,
    'GET'
  );
  const contentRange = probe.headers.get('content-range');
  const match = contentRange && /\/(\d+)\s*$/.exec(contentRange);
  if (match) {
    return {
      total: Number(match[1]),
      contentType: probe.headers.get('content-type') || 'application/octet-stream',
    };
  }

  return null;
}

// ---------- Raw TCP media proxy ----------
// Cloudflare's HTTP fetch to some Xtream origins takes 30s+ for ranges at a
// high offset (the origin appears to treat the worker's HTTP egress path
// differently). A raw HTTP/1.1 request over a Workers TCP socket is served
// immediately, so VOD media is proxied this way with fetch as fallback.

function concatBytes(chunks, total) {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function findHeaderEnd(bytes) {
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) {
      return i;
    }
  }
  return -1;
}

function parseHttpHead(text) {
  const lines = text.split('\r\n');
  const match = /^HTTP\/\d\.\d\s+(\d{3})\s*(.*)$/.exec(lines[0] || '');
  const headers = {};
  for (const line of lines.slice(1)) {
    const idx = line.indexOf(':');
    if (idx > 0) headers[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
  }
  return {
    status: match ? Number(match[1]) : 0,
    statusText: match ? match[2] || '' : '',
    headers,
  };
}

async function tcpHttpRequest(target, reqHeaders, method = 'GET', redirects = 0) {
  const url = new URL(target);
  if (url.protocol !== 'http:') throw new Error('TCP proxy only supports http');
  const port = url.port ? Number(url.port) : 80;
  const socket = connect({ hostname: url.hostname, port, secureTransport: 'off' });

  try {
    await socket.opened;
    const writer = socket.writable.getWriter();
    const lines = [
      `${method} ${url.pathname}${url.search} HTTP/1.1`,
      `Host: ${url.host}`,
      `User-Agent: ${reqHeaders['user-agent'] || DEFAULT_UA}`,
      `Accept: ${reqHeaders.accept || '*/*'}`,
      'Accept-Encoding: identity',
      'Connection: close',
    ];
    if (reqHeaders.range) lines.push(`Range: ${reqHeaders.range}`);
    await writer.write(new TextEncoder().encode(lines.join('\r\n') + '\r\n\r\n'));
    writer.releaseLock();

    const reader = socket.readable.getReader();
    const chunks = [];
    let total = 0;
    while (total < 64 * 1024) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
      const joined = concatBytes(chunks, total);
      const headerEnd = findHeaderEnd(joined);
      if (headerEnd < 0) continue;

      const parsed = parseHttpHead(new TextDecoder().decode(joined.slice(0, headerEnd)));
      const preBody = joined.slice(headerEnd + 4);

      if (parsed.status >= 300 && parsed.status < 400) {
        const location = parsed.headers['location'];
        try { await reader.cancel(); } catch { /* ignore */ }
        try { socket.close(); } catch { /* ignore */ }
        if (location && redirects < MAX_REDIRECTS) {
          return tcpHttpRequest(new URL(location, url).toString(), reqHeaders, method, redirects + 1);
        }
        return { ...parsed, reader: null, preBody: new Uint8Array(0), socket: null };
      }

      return { ...parsed, reader, preBody, socket };
    }

    try { await reader.cancel(); } catch { /* ignore */ }
    try { socket.close(); } catch { /* ignore */ }
    throw new Error('No HTTP response headers');
  } catch (err) {
    try { socket.close(); } catch { /* ignore */ }
    throw err;
  }
}

function tcpMediaStream(tcp) {
  const { reader, socket } = tcp;
  let preBody = tcp.preBody && tcp.preBody.byteLength ? tcp.preBody : null;
  const lengthHeader = tcp.headers['content-length'];
  let remaining = lengthHeader ? Number(lengthHeader) : null;
  if (!Number.isFinite(remaining)) remaining = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    try { reader && reader.cancel(); } catch { /* ignore */ }
    try { socket && socket.close(); } catch { /* ignore */ }
  };

  return new ReadableStream({
    start(controller) {
      if (preBody) {
        let chunk = preBody;
        if (remaining !== null && chunk.byteLength > remaining) chunk = chunk.slice(0, remaining);
        controller.enqueue(chunk);
        if (remaining !== null) remaining -= chunk.byteLength;
        preBody = null;
      }
      if (remaining === 0) {
        controller.close();
        close();
      }
    },
    async pull(controller) {
      if (remaining !== null && remaining <= 0) {
        controller.close();
        close();
        return;
      }
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          close();
          return;
        }
        let chunk = value;
        if (remaining !== null && chunk.byteLength > remaining) chunk = chunk.slice(0, remaining);
        if (chunk.byteLength) controller.enqueue(chunk);
        if (remaining !== null) remaining -= chunk.byteLength;
        if (remaining === 0) {
          controller.close();
          close();
        }
      } catch (err) {
        close();
        controller.error(err);
      }
    },
    cancel() {
      close();
    },
  });
}

const VOD_MEDIA_RE = /\.(mp4|mkv|avi|mov|webm|m4v)(\?|$)/i;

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
    'Access-Control-Allow-Methods': 'GET, HEAD, PUT, OPTIONS',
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
  async fetch(request, env) {
    const requestUrl = new URL(request.url);
    const target = requestUrl.searchParams.get('url');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    // Cross-device cloud sync endpoint: GET/PUT /sync/SBX-XXXXXX
    if (requestUrl.pathname.startsWith('/sync/')) {
      const code = decodeURIComponent(requestUrl.pathname.slice('/sync/'.length))
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '');
      if (!code || code.length < 4) {
        return jsonResponse({ error: 'Invalid sync code' }, 400);
      }
      if (!env || !env.SYNC_KV) {
        return jsonResponse({ error: 'SYNC_KV binding not configured in Cloudflare Worker' }, 503);
      }

      if (request.method === 'GET') {
        const data = await env.SYNC_KV.get(`sync:${code}`);
        if (!data) return jsonResponse({ error: 'Not found' }, 404);
        return new Response(data, {
          status: 200,
          headers: { ...corsHeaders(), 'content-type': 'application/json; charset=utf-8' },
        });
      }

      if (request.method === 'PUT') {
        const body = await request.text();
        if (body.length > 2 * 1024 * 1024) {
          return jsonResponse({ error: 'Payload too large' }, 413);
        }
        await env.SYNC_KV.put(`sync:${code}`, body);
        return jsonResponse({ ok: true, code });
      }

      return new Response('Method not allowed', { status: 405, headers: corsHeaders() });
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

    // VOD media goes through a raw TCP socket first. This avoids the slow
    // Cloudflare HTTP path for high-offset ranges and lets the browser read
    // the real MKV cues at the end of the file, so playback and seeking work.
    if (
      request.method === 'GET' &&
      targetUrl.protocol === 'http:' &&
      headers['range'] &&
      VOD_MEDIA_RE.test(targetUrl.pathname)
    ) {
      try {
        const tcp = await tcpHttpRequest(targetUrl.toString(), headers);
        if (tcp && tcp.reader && (tcp.status === 200 || tcp.status === 206)) {
          const contentType = tcp.headers['content-type'] || 'application/octet-stream';
          const chunked = /chunked/i.test(tcp.headers['transfer-encoding'] || '');
          if (!chunked && !/mpegurl/i.test(contentType)) {
            const responseHeaders = corsHeaders({
              'Content-Type': contentType,
              'Accept-Ranges': tcp.headers['accept-ranges'] || 'bytes',
              'Cache-Control': tcp.headers['cache-control'] || 'no-store',
            });
            if (tcp.headers['content-range']) responseHeaders['Content-Range'] = tcp.headers['content-range'];
            if (tcp.headers['content-length']) responseHeaders['Content-Length'] = tcp.headers['content-length'];
            if (tcp.headers['last-modified']) responseHeaders['Last-Modified'] = tcp.headers['last-modified'];
            if (tcp.headers['etag']) responseHeaders['ETag'] = tcp.headers['etag'];
            return new Response(tcpMediaStream(tcp), {
              status: tcp.status,
              statusText: tcp.statusText,
              headers: responseHeaders,
            });
          }
        }
        try { if (tcp && tcp.socket) tcp.socket.close(); } catch { /* ignore */ }
      } catch (err) {
        console.warn('TCP media proxy failed, using fetch:', (err && err.message) || err);
      }
    }

    // Some Xtream origins serve ranges by reading the file from byte 0 up to
    // the requested offset. A browser opening an MP4 asks for `bytes=0-` and
    // then probes the tail for the `moov` atom; that tail can take 30s+.
    // When `moov` is at the front (faststart), answering the first request
    // with a bounded 8 MB chunk gives the browser the `moov` immediately and
    // avoids the slow tail probe. Subsequent open-ended ranges stream normally.
    if (headers['range']) {
      const firstRange = /^bytes=(\d+)-$/.exec(headers['range'].trim());
      if (firstRange && Number(firstRange[1]) === 0) {
        headers['range'] = 'bytes=0-8388607';
      }
    }

    // Chromium probes the tail of every MP4 to check for a trailing `moov`
    // atom. Through Cloudflare that single small range can take 30-40s on
    // some Xtream origins. For faststart files the `moov` is already at the
    // front, so answer only that tiny open-ended tail probe with zeroes.
    // This keeps the real stream (and every normal seek) untouched.
    const tailRange = /^bytes=(\d+)-(\d*)$/.exec((headers['range'] || '').trim());
    if (tailRange) {
      const start = Number(tailRange[1]);
      const TAIL_WINDOW = 64 * 1024;
      if (start > 64 * 1024 * 1024) {
        const info = await getMediaInfo(targetUrl.toString());
        const isMkv =
          /matroska/i.test(info?.contentType || '') || /\.mkv(\?|$)/i.test(targetUrl.toString());
        if (
          info &&
          Number.isFinite(info.total) &&
          start >= info.total - TAIL_WINDOW &&
          start < info.total &&
          (isMkv || (await isFaststartMp4(targetUrl.toString(), info.contentType)))
        ) {
          const requestedEnd = tailRange[2] ? Number(tailRange[2]) : info.total - 1;
          const end = Math.min(requestedEnd, info.total - 1);
          const length = end - start + 1;
          return new Response(new Uint8Array(length), {
            status: 206,
            headers: corsHeaders({
              'Content-Type': info.contentType,
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes ${start}-${end}/${info.total}`,
              'Content-Length': String(length),
            }),
          });
        }
      }
    }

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
