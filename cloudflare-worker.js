// ============================================================================
// STREAMBOX - Cloudflare Worker Proxy (CORS)
// ============================================================================
// Despliega este código en https://workers.cloudflare.com/
// Te dará una URL tipo: https://streambox-proxy.tudominio.workers.dev
// Luego configura VITE_MKV_PROXY_URL en tu .env con esa URL
// ============================================================================

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const target = url.searchParams.get('url');

    // Health check
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('OK - STREAMBOX MKV Proxy', {
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }

    if (!target) {
      return new Response(
        JSON.stringify({ error: 'Missing url parameter. Usage: ?url=<encoded-mkv-url>' }),
        { status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
      );
    }

    // Manejo de preflight CORS
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Range, User-Agent, Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Solo permitir GET y HEAD
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405 });
    }

    // Reenviar headers importantes para Range requests
    const headers = {};
    if (request.headers.has('range')) headers['Range'] = request.headers.get('range');
    if (request.headers.has('user-agent')) headers['User-Agent'] = request.headers.get('user-agent');
    if (request.headers.has('accept')) headers['Accept'] = request.headers.get('accept');

    try {
      const res = await fetch(target, { headers });

      // Devolver con CORS habilitado para que el navegador pueda leer los bytes
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Range, User-Agent',
          'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
          'Accept-Ranges': res.headers.get('accept-ranges') || 'bytes',
          'Content-Range': res.headers.get('content-range') || '',
          'Content-Length': res.headers.get('content-length') || '',
          'Content-Type': res.headers.get('content-type') || 'application/octet-stream',
        },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err.message }),
        { status: 502, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
      );
    }
  },
};
