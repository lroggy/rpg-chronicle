import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { ChannelType, REST, Routes, type APIChannel } from 'discord.js';
import { record } from './bot.js';
import type { VoiceControls } from './controls.js';

export async function dashboard(path: string, open = true) {
  const config = JSON.parse(readFileSync(path, 'utf8'));
  const allowed = new Set<string>([config.channelId, ...(config.channelIds ?? [])]);
  const html = readFileSync(new URL('../../ui/voice.html', import.meta.url));
  let session: VoiceControls | undefined;
  let message = 'Hors du vocal';
  let channel = '';
  let busy = false;
  let origin = '';
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if ('http://' + req.headers.host !== origin) { res.writeHead(403).end(); return; }
    const url = new URL(req.url ?? '/', origin);
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const json = (value: unknown) => res.end(JSON.stringify(value));
    try {
      if (req.method === 'GET' && url.pathname === '/state') {
        json({ campaign: config.campaign, channel, message, busy, session: session?.snapshot() });
      } else if (req.method === 'GET' && url.pathname === '/channels') {
        const token = process.env[config.tokenEnv];
        if (!token) throw new Error('Token Discord absent');
        const channels = await new REST().setToken(token).get(Routes.guildChannels(config.guildId)) as APIChannel[];
        json(channels.filter(c => allowed.has(c.id) && c.type === ChannelType.GuildVoice)
          .map(c => ({ id: c.id, name: c.name })));
      } else if (req.method === 'POST' && url.pathname === '/action' && req.headers.origin === origin) {
        if (busy) throw new Error('Commande en cours');
        busy = true;
        try {
          const command = url.searchParams.get('command') ?? '';
          if (command === 'join') {
            const id = url.searchParams.get('channel') ?? '';
            if (session || !allowed.has(id)) throw new Error('Salon indisponible');
            session = await record(path, id, result => { session = undefined; channel = ''; message = result; });
            channel = id;
          } else {
            if (!session) throw new Error('Rejoins d’abord un salon');
            await session.action(command);
          }
          json({ ok: true });
        } finally { busy = false; }
      } else res.writeHead(404).end();
    } catch (error) {
      res.statusCode = 409;
      json({ error: error instanceof Error ? error.message : 'Commande impossible' });
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', ok);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Adresse locale indisponible');
  origin = 'http://127.0.0.1:' + address.port;
  console.log('Interface locale : ' + origin);
  if (open) {
    const windows = process.platform === 'win32';
    const child = spawn(windows ? 'rundll32.exe' : 'xdg-open',
      windows ? ['url.dll,FileProtocolHandler', origin] : [origin], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => console.log('Ouvre le lien affiché ci-dessus.'));
    child.unref();
  }
  return { origin, server };
}
