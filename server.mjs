import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT || 5173);
const files = new Map([
  ['/index.html', 'text/html'],
  ['/app.js', 'text/javascript'],
  ['/player.html', 'text/html'],
  ['/player.js', 'text/javascript'],
]);

async function twitchTitle(query) {
  const clientId = process.env.TWITCH_CLIENT_ID;
  const token = process.env.TWITCH_ACCESS_TOKEN;
  if (!clientId || !token) return '';
  const endpoint = new URL('https://api.twitch.tv/helix/');
  for (const [key, resource] of [['channel', 'streams'], ['video', 'videos'], ['clip', 'clips']]) {
    const value = query.get(key);
    if (!value || !/^[\w-]{1,150}$/.test(value)) continue;
    endpoint.pathname += resource;
    endpoint.searchParams.set(key === 'channel' ? 'user_login' : 'id', value);
    const response = await fetch(endpoint, {
      headers: { 'Client-Id': clientId, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return '';
    return (await response.json()).data?.[0]?.title || '';
  }
  return '';
}

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/twitch-title') {
    const query = new URLSearchParams(req.url.slice(path.length));
    const title = await twitchTitle(query).catch(() => '');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(title);
  }
  const file = path === '/' ? '/index.html' : path;
  if (!files.has(file)) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL('./public' + file, import.meta.url));
    res.writeHead(200, {
      'Content-Type': files.get(file) + '; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(500).end('Unable to read file');
  }
}).listen(port, 'localhost', () => console.log('Stream Desk: http://localhost:' + port));
