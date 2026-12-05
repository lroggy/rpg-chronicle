import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { ChannelType, REST, Routes, type APIChannel } from 'discord.js';
import { deleteSession, sessionList, sessionSummary, transcript } from './summary.js';
import { processInBackground } from './process.js';
import { audioExcerpt, review, saveCharacter, saveCorrection } from './review.js';
import { addCampaignTerm } from './lexicon.js';
import { genericProfilePath, readVoiceConfig } from './config.js';
import { chronicle } from './chronicle.js';
import { notionDestination, publicationStatus, publishNotion } from './notion.js';
import { readReports, saveReport } from './reports.js';
import { record } from './bot.js';
import type { VoiceControls } from './controls.js';

function campaignProfile(path: string) {
  const config = readVoiceConfig(path);
  if ((config.campaign !== 'generique' && !config.applicationId) || !config.tokenEnv || !config.campaign || config.enabled === false) return;
  const title = String(config.displayName ?? config.campaign.replace(/(^|-)([a-z])/g,
    (_: string, separator: string, letter: string) => (separator ? ' ' : '') + letter.toUpperCase()));
  return { path, config, title, allowed: new Set<string>([config.channelId, ...(config.channelIds ?? [])]) };
}

export async function dashboard(open = true) {
  const root = 'local/campaigns';
  const paths = existsSync(root) ? readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => join(root, entry.name, 'voice.json')).filter(existsSync) : [];
  const profiles = new Map<string, NonNullable<ReturnType<typeof campaignProfile>>>();
  for (const file of paths) {
    try {
      const profile = campaignProfile(file);
      if (profile) profiles.set(profile.config.campaign, profile);
    } catch { console.error('Configuration illisible :', file); }
  }
  if (!profiles.has('generique')) {
    const builtin = campaignProfile(genericProfilePath);
    if (builtin) profiles.set('generique', builtin);
  }
  const campaigns = [...profiles.values()].map(({ config, title }) => ({
    id: config.campaign, title, bot: String(config.botName ?? config.applicationId),
    needsSetup: config.campaign === 'generique' && (
      ![config.applicationId, config.guildId, config.channelId, config.operatorId].every(id => /^\d{17,20}$/.test(id ?? '')) ||
      !process.env[config.tokenEnv]),
  }));
  let selected = campaigns.length === 1 ? campaigns[0].id : '';
  const html = readFileSync(new URL('../../ui/voice.html', import.meta.url));
  const reviewHtml = readFileSync(new URL('../../ui/review.html', import.meta.url));
  const reportsHtml = readFileSync(new URL('../../ui/reports.html', import.meta.url));
  const publishing = new Set<string>();
  let reportJob: { campaign: string; id: string; progress: string; running: boolean } | undefined;
  let session: VoiceControls | undefined;
  let job: { id: string; progress: string } | undefined;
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
    if (req.method === 'GET' && ['/review','/reports'].includes(url.pathname)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(url.pathname === '/review' ? reviewHtml : reportsHtml);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const json = (value: unknown) => res.end(JSON.stringify(value));
    try {
      const profile = profiles.get(selected);
      if (req.method === 'GET' && url.pathname === '/state') {
        json({ campaigns, campaign: selected, channel, message, busy: busy || !!job || !!reportJob?.running, job, session: session?.snapshot() });
      } else if (['/reports-data','/reports-generate','/reports-save','/reports-publish'].includes(url.pathname)) {
        const campaign = url.searchParams.get('campaign') ?? '';
        const id = url.searchParams.get('id') ?? '';
        const target = profiles.get(campaign);
        if (!target) throw new Error('Campagne indisponible');
        const publicationKey = campaign + ':' + id;
        const ownJob = reportJob?.campaign === campaign && reportJob.id === id ? reportJob : undefined;
        if (req.method === 'GET' && url.pathname === '/reports-data') {
          const result = readReports(campaign,id);
          let publication;
          try { publication = publicationStatus(campaign,id,notionDestination(readVoiceConfig(target.path).notion)); }
          catch { publication = { error: 'Configuration Notion invalide.' }; }
          json({ ...result, publication, job: ownJob, busy: !!session || !!job || !!reportJob?.running });
        } else if (req.method === 'POST' && req.headers.origin === origin && url.pathname === '/reports-generate') {
          if (busy || job || session || reportJob?.running) throw new Error('Une session ou un traitement est en cours.');
          readReports(campaign,id);
          const task = { campaign, id, progress: 'Démarrage de la génération', running: true };
          reportJob = task;
          void chronicle(target.path,id,progress => { task.progress = progress; })
            .then(() => { task.progress = 'Brouillons générés'; })
            .catch(error => { task.progress = error instanceof Error ? error.message : 'Échec de la génération.'; })
            .finally(() => { task.running = false; });
          json({ ok: true });
        } else if (req.method === 'POST' && req.headers.origin === origin && ['/reports-save','/reports-publish'].includes(url.pathname)) {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 850000) throw new Error('Compte-rendu trop long.');
            chunks.push(chunk);
          }
          if (reportJob?.running && reportJob.campaign === campaign && reportJob.id === id) throw new Error('La génération est en cours.');
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (url.pathname === '/reports-save') {
            if (publishing.has(publicationKey)) throw new Error('Une publication est en cours.');
            json(saveReport(campaign,id,input));
          } else {
            const destination = notionDestination(readVoiceConfig(target.path).notion);
            if (!destination) throw new Error('Configure la destination Notion de la campagne.');
            if (publishing.has(publicationKey)) throw new Error('Une publication est en cours.');
            publishing.add(publicationKey);
            try { json(await publishNotion(campaign,id,destination,input?.version)); }
            finally { publishing.delete(publicationKey); }
          }
        } else res.writeHead(404).end();
      } else if (['/review-data', '/review-audio', '/review-save', '/review-lexicon', '/review-character'].includes(url.pathname)) {
        const campaign = url.searchParams.get('campaign') ?? '';
        const id = url.searchParams.get('id') ?? '';
        const reviewProfile = profiles.get(campaign);
        if (!reviewProfile) throw new Error('Campagne indisponible');
        if (req.method === 'GET' && url.pathname === '/review-data') json(review(campaign, id));
        else if (req.method === 'GET' && url.pathname === '/review-audio') {
          const clip = await audioExcerpt(campaign, id, Number(url.searchParams.get('index') ?? NaN));
          res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': clip.length }).end(clip);
        } else if (req.method === 'POST' && ['/review-save', '/review-lexicon', '/review-character'].includes(url.pathname) && req.headers.origin === origin) {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 32000) throw new Error('Correction trop longue');
            chunks.push(chunk);
          }
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (url.pathname === '/review-lexicon') json(addCampaignTerm(reviewProfile.path, campaign, input));
          else if (url.pathname === '/review-character') json(saveCharacter(campaign, id, input));
          else json(saveCorrection(campaign, id, input));
        } else res.writeHead(404).end();
      } else if (req.method === 'GET' && ['/sessions','/summary','/transcript'].includes(url.pathname)) {
        if (!profile || url.searchParams.get('campaign') !== selected) throw new Error('Choisis la campagne');
        const id = url.searchParams.get('id') ?? '';
        if (url.pathname === '/sessions') json(await sessionList(selected));
        else if (url.pathname === '/summary') json(await sessionSummary(selected,id));
        else {
          const content = await transcript(selected,id);
          res.setHeader('Content-Type','text/plain; charset=utf-8');
          res.end(content);
        }
      } else if (req.method === 'GET' && url.pathname === '/channels') {
        if (!profile || (url.searchParams.has('campaign') && url.searchParams.get('campaign') !== selected)) {
          throw new Error('Choisis la campagne');
        }
        if (campaigns.find(c => c.id === selected)?.needsSetup) throw new Error('Configurer le bot de Nilo.');
        const { config, allowed } = profile;
        const token = process.env[config.tokenEnv];
        if (!token) throw new Error('Token Discord absent');
        const channels = await new REST().setToken(token).get(Routes.guildChannels(config.guildId)) as APIChannel[];
        json(channels.filter(c => allowed.has(c.id) && c.type === ChannelType.GuildVoice)
          .map(c => ({ id: c.id, name: c.name })));
      } else if (req.method === 'POST' && url.pathname === '/action' && req.headers.origin === origin) {
        if (busy || job || reportJob?.running) throw new Error('Commande en cours');
        busy = true;
        try {
          const command = url.searchParams.get('command') ?? '';
          const campaign = url.searchParams.get('campaign');
          if (command === 'select') {
            if (session || !campaign || !profiles.has(campaign)) throw new Error('Changement de campagne indisponible');
            selected = campaign;
            message = 'Hors du vocal';
          } else if (!profile || campaign !== selected) {
            throw new Error('Vérifie la campagne sélectionnée');
          } else if (command === 'delete-session') {
            const id = url.searchParams.get('id') ?? '';
            if (session) throw new Error('Quitte le salon avant de supprimer une session.');
            if (!id || url.searchParams.get('confirm') !== id) throw new Error('Confirme la suppression de cette session.');
            if (publishing.has(campaign + ':' + id)) throw new Error('Une publication est en cours.');
            deleteSession(selected, id);
          } else if (command === 'retry-session') {
            if (session) throw new Error('Une session est en cours');
            const id = url.searchParams.get('id') ?? '';
            const report = await sessionSummary(selected,id);
            if (!report.hasAudio || report.hasTranscript) throw new Error('Cette session ne nécessite pas de relance');
            const task = { id, progress: 'Export des pistes' };
            job = task;
            void processInBackground(profile.path,id,stage => { task.progress = stage; }, report.status === 'interrupted')
              .then(() => { message = 'Transcription prête sur le PC'; })
              .catch(() => { message = 'Échec du traitement. Les pistes sont conservées.'; })
              .finally(() => { job = undefined; });
          } else if (command === 'join') {
            const { path, allowed } = profile;
            const id = url.searchParams.get('channel') ?? '';
            if (session || !allowed.has(id)) throw new Error('Salon indisponible');
            session = await record(path, id, result => { session = undefined; channel = ''; message = result; });
            channel = id;
          } else {
            if (!session) throw new Error('Rejoins d’abord un salon');
            await session.action(command, url.searchParams.get('participant') ?? undefined);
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
