import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { ChannelType, REST, Routes, type APIChannel } from 'discord.js';
import { deleteSession, readSessionMarkers, sessionList, sessionSummary, transcript } from './summary.js';
import { processInBackground } from './process.js';
import { audioExcerpt, proposeExcerpt, saveAnnotations, saveCharacter, saveCorrection } from './review.js';
import { correctedTranscriptFile, reviewDialogue, writeCorrectedTranscript } from './dialogue.js';
import { addCampaignTerm, editLexicon, readLexiconEditor } from './lexicon.js';
import { chronicleOptions, discordToken, genericProfilePath, readVoiceConfig } from './config.js';
import { CampaignSetupError, saveCampaignSetup, setupVoiceChannels } from './setup.js';
import { saveParticipant } from './participants.js';
import { chronicle } from './chronicle.js';
import { notionDestination, publicationStatus, publishNotion } from './notion.js';
import { readReports, saveReport } from './reports.js';
import { searchCampaignMemory } from './memory.js';
import { record } from './bot.js';
import { machineStatus } from './runtime-status.js';
import { defaultWhisperModel, installedWhisperModels, saveWhisperModel } from './transcription-models.js';
import { ambianceChunk } from './ambiance.js';
import { readMusicLibrary, rememberMusicDuration, saveMusicLibrary } from './music-library.js';
import { openDesktopWindow } from './desktop-window.js';
import type { VoiceControls } from './controls.js';
import { startDiceBots } from '../dice/discord.js';
import { existingCampaignProfile, localCampaignRoot } from '../campaign/profile.js';

const desktopService = 'rpg-chronicle-desktop';

function campaignProfile(path: string) {
  const config = readVoiceConfig(path);
  if ((config.campaign !== 'generique' && !config.applicationId) || !config.tokenEnv || !config.campaign || config.enabled === false) return;
  const title = String(config.displayName ?? config.campaign.replace(/(^|-)([a-z])/g,
    (_: string, separator: string, letter: string) => (separator ? ' ' : '') + letter.toUpperCase()));
  return { path, config, title, allowed: new Set(config.channels.voice) };
}

export async function dashboard(open = true) {
  const port = open ? Number(process.env.RPG_PANEL_PORT ?? 47831) : 0;
  if (!Number.isInteger(port) || port < (open ? 1 : 0) || port > 65535) throw new Error('Port de régie invalide.');
  const root = localCampaignRoot();
  const paths = existsSync(root) ? readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => join(root, entry.name)) : [];
  const profiles = new Map<string, NonNullable<ReturnType<typeof campaignProfile>>>();
  for (const directory of paths) {
    try {
      const file = existingCampaignProfile(directory);
      if (!file) continue;
      const profile = campaignProfile(file);
      if (profile) profiles.set(profile.config.campaign, profile);
    } catch { console.error('Configuration illisible :', directory); }
  }
  if (!profiles.has('generique')) {
    const builtin = campaignProfile(genericProfilePath);
    if (builtin) profiles.set('generique', builtin);
  }
  const choices = new Map<string, string>();
  const campaigns = () => [...profiles.values()].map(({ config, title, path }) => {
    const active = choices.has(config.campaign) ? readVoiceConfig(path, choices.get(config.campaign)) : config;
    return {
      id: config.campaign, title, bot: active.botName, botChoice: active.selectedBot,
      botChoices: config.choices,
      needsSetup: active.sharedBot && (
        ![active.applicationId, active.guildId, active.channelId, active.operatorId].every(id => /^\d{17,20}$/.test(id ?? '')) ||
        !discordToken(active.tokenEnv)),
    };
  });
  let selected = profiles.size === 1 ? profiles.keys().next().value ?? '' : '';
  const pages = new Map([
    ['/', 'voice.html'], ['/review', 'review.html'], ['/reports', 'reports.html'], ['/transcript-view', 'transcript.html'],
    ['/memory', 'memory.html'], ['/campaign-setup', 'campaign-setup.html'], ['/lexicon', 'lexicon.html'],
  ].map(([route, name]) => [route, readFileSync(new URL('../../ui/' + name, import.meta.url))]));
  const studio = readFileSync(new URL('../../ui/studio.css', import.meta.url));
  const studioScripts = new Map(['ambiance-worklet.js', 'ambiance-desktop.js', 'ambiance-broadcast.js', 'field-help.js'].map(name =>
    ['/' + name, readFileSync(new URL('../../ui/' + name, import.meta.url))]));
  const publishing = new Set<string>();
  let reportJob: { campaign: string; id: string; progress: string; running: boolean } | undefined;
  let session: VoiceControls | undefined;
  let job: { id: string; progress: string } | undefined;
  let message = 'Hors du vocal';
  let channel = '';
  let busy = false;
  let campaignSetupRevision = 0;
  let origin = '';
  async function openWindow() {
    const child = await openDesktopWindow(origin);
    child.once('exit', (code) => {
      if (code === 0 && !session && !busy && !job && !reportJob?.running && !publishing.size) server.close();
    });
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if ('http://' + req.headers.host !== origin) { res.writeHead(403).end(); return; }
    const url = new URL(req.url ?? '/', origin);
    if (req.method === 'GET' && url.pathname === '/ambiance') {
      res.writeHead(302, { Location: '/#ambiance' }).end();
      return;
    }
    const page = pages.get(url.pathname);
    if (req.method === 'GET' && page) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/studio.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' }).end(studio);
      return;
    }
    const studioScript = studioScripts.get(url.pathname);
    if (req.method === 'GET' && studioScript) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(studioScript);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const json = (value: unknown) => res.end(JSON.stringify(value));
    try {
      const profile = profiles.get(selected);
      if (req.method === 'GET' && url.pathname === '/state') {
        const ollama = profile && chronicleOptions(profile.config.chronicle);
        json({ campaigns: campaigns(), campaign: selected, channel, message, busy: busy || !!job || !!reportJob?.running,
          job, session: session?.snapshot(), generation: reportJob?.running ? reportJob.progress : undefined,
          dice: dice.view(selected), campaignSetupRevision,
          models: profile ? {
            ollama: { model: ollama?.model, port: ollama?.port },
            whisper: { model: profile.config.transcription?.model ?? defaultWhisperModel,
              device: profile.config.transcription?.device ?? 'cuda', installed: installedWhisperModels() },
          } : undefined,
        });
      } else if (req.method === 'GET' && url.pathname === '/dice/channels') {
        if (!profile || url.searchParams.get('campaign') !== selected) throw new Error('Choisis la campagne.');
        const campaign = selected;
        const channels = await dice.channels(campaign);
        json({ channels, channelId: dice.view(campaign)?.channelId ?? null });
      } else if (req.method === 'POST' && req.headers.origin === origin &&
          ['/dice/channel','/dice/panel'].includes(url.pathname)) {
        if (!profile || url.searchParams.get('campaign') !== selected) throw new Error('Choisis la campagne.');
        const channelId = url.searchParams.get('channel') ?? '';
        if (url.pathname === '/dice/channel') json(await dice.changeChannel(selected, channelId, url.searchParams.get('previous') || null));
        else json({ url: await dice.republish(selected, channelId) });
      } else if (req.method === 'GET' && url.pathname === '/ambiance/status') {
        json(session?.ambiance.status() ?? null);
      } else if (url.pathname === '/ambiance/library' &&
          (req.method === 'GET' || (['PUT', 'PATCH'].includes(req.method ?? '') && req.headers.origin === origin))) {
        const campaign = url.searchParams.get('campaign');
        if (!profile || campaign !== selected) throw new Error('La campagne sélectionnée a changé.');
        const directory = profile.path === genericProfilePath ? join(root, 'generique') : dirname(profile.path);
        if (req.method === 'GET') json(readMusicLibrary(directory));
        else {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 2 * 1024 * 1024) throw new Error('Bibliothèque musicale trop volumineuse.');
            chunks.push(chunk);
          }
          if (campaign !== selected) throw new Error('La campagne sélectionnée a changé.');
          const input: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          json(req.method === 'PATCH' ? rememberMusicDuration(directory, input) : saveMusicLibrary(directory, input));
        }
      } else if (req.method === 'GET' && url.pathname === '/desktop/status') {
        json(desktopService);
      } else if (req.method === 'POST' && req.headers.origin === origin && url.pathname === '/desktop/open') {
        await openWindow();
        json({ ok: true });
      } else if (req.method === 'POST' && req.headers.origin === origin && url.pathname === '/ambiance/start') {
        const voice = session?.ambiance;
        if (!voice || voice.status().session !== url.searchParams.get('session')) throw new Error('Le salon actif a changé. Réessaie.');
        json({ id: voice.start() });
      } else if (req.method === 'POST' && req.headers.origin === origin &&
          (url.pathname === '/ambiance/chunk' || url.pathname === '/ambiance/stop')) {
        const id = url.searchParams.get('id');
        if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('Identifiant de diffusion invalide.');
        if (url.pathname === '/ambiance/stop') session?.ambiance.stop(id);
        else {
          const voice = session?.ambiance;
          const chunk = await ambianceChunk(req);
          if (!chunk || !voice || voice !== session?.ambiance) throw new Error('Le flux audio est indisponible.');
          voice.append(id, chunk);
        }
        res.writeHead(204).end();
      } else if (req.method === 'GET' && url.pathname === '/runtime-status') {
        const ports = [...profiles.values()].map(({ config }) => chronicleOptions(config.chronicle).port);
        json(await machineStatus(ports));
      } else if (req.method === 'GET' && url.pathname === '/campaign-setup-data') {
        const nilo = profiles.get('generique');
        const defaults = profile?.config.guildId ? profile : nilo;
        const connection = (config: typeof nilo) => ({
          guildId: config?.config.guildId ?? '', channelId: config?.config.channelId ?? '',
          operatorId: config?.config.operatorId ?? '',
        });
        json({ used: [...profiles.keys()], nilo: {
          ...connection(nilo), ready: Boolean(nilo && discordToken(nilo.config.tokenEnv)),
          applicationId: nilo?.config.applicationId,
        }, defaults: { ...connection(defaults), title: defaults?.title } });
      } else if (req.method === 'POST' && ['/campaign-setup','/campaign-setup/channels','/participant'].includes(url.pathname) && req.headers.origin === origin) {
        const setup = url.pathname === '/campaign-setup';
        const lookup = url.pathname === '/campaign-setup/channels';
        if (busy || job || ((setup || lookup) && session) || reportJob?.running) throw new Error('Une session ou un traitement est en cours.');
        if (!lookup) busy = true;
        try {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 4000) throw new Error('Configuration trop longue.');
            chunks.push(chunk);
          }
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (lookup) {
            json(await setupVoiceChannels(input, profiles.get('generique')?.path ?? genericProfilePath));
            return;
          } else if (setup) {
            const { campaign, file } = saveCampaignSetup(input);
            const target = campaignProfile(file);
            if (!target) throw new Error('Profil indisponible.');
            profiles.set(campaign, target);
            choices.delete(campaign);
            selected = campaign;
            campaignSetupRevision++;
            message = campaign === 'generique' ? 'Configuration Nilo enregistrée.' : 'Campagne créée · ' + target.title;
          } else {
            const current = session?.snapshot();
            if (!current || input?.campaign !== selected || input.session !== current.id ||
                !current.participants.some(person => person.id === input.id)) throw new Error('Ce participant n’est plus disponible.');
            saveParticipant(selected, input.id, input.profile);
            session?.refreshParticipants();
          }
          json({ ok: true });
        } finally { if (!lookup) busy = false; }
      } else if (req.method === 'GET' && url.pathname === '/memory-data') {
        const campaign = url.searchParams.get('campaign') ?? '';
        if (!profiles.has(campaign)) throw new Error('Campagne indisponible');
        json(await searchCampaignMemory(campaign, url.searchParams.get('q') ?? ''));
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
      } else if (url.pathname === '/lexicon-data' || url.pathname === '/lexicon-preview') {
        const campaign = url.searchParams.get('campaign') ?? '';
        const target = profiles.get(campaign);
        if (!target) throw new Error('Campagne indisponible.');
        if (req.method === 'GET' && url.pathname === '/lexicon-data') json(readLexiconEditor(campaign));
        else if (req.method === 'POST' && req.headers.origin === origin) {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 512000) throw new Error('Lexique trop volumineux.');
            chunks.push(chunk);
          }
          json(await editLexicon(target.path, campaign, url.searchParams.get('id') ?? '',
            JSON.parse(Buffer.concat(chunks).toString('utf8')), url.pathname === '/lexicon-data'));
        } else res.writeHead(404).end();
      } else if (['/review-data', '/review-markers', '/review-audio', '/review-save', '/review-lexicon', '/review-character', '/review-annotations', '/review-retranscribe'].includes(url.pathname)) {
        const campaign = url.searchParams.get('campaign') ?? '';
        const id = url.searchParams.get('id') ?? '';
        const reviewProfile = profiles.get(campaign);
        if (!reviewProfile) throw new Error('Campagne indisponible');
        if (req.method === 'GET' && url.pathname === '/review-data') json(reviewDialogue(campaign, id));
        else if (req.method === 'GET' && url.pathname === '/review-markers') json(await readSessionMarkers(campaign, id));
        else if (req.method === 'GET' && url.pathname === '/review-audio') {
          const clip = await audioExcerpt(campaign, id, Number(url.searchParams.get('index') ?? NaN),
            url.searchParams.get('context') === '1');
          res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': clip.length }).end(clip);
        } else if (req.method === 'POST' && ['/review-save', '/review-lexicon', '/review-character', '/review-annotations', '/review-retranscribe'].includes(url.pathname) && req.headers.origin === origin) {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 32000) throw new Error('Correction trop longue');
            chunks.push(chunk);
          }
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (url.pathname === '/review-lexicon') json(addCampaignTerm(reviewProfile.path, campaign, input));
          else if (url.pathname === '/review-retranscribe') {
            if (busy || job || session || reportJob?.running) throw new Error('Une session ou un traitement est en cours.');
            job = { id, progress: 'Whisper · Retranscription d’une réplique' };
            try { json(await proposeExcerpt(reviewProfile.path, campaign, id, input)); }
            finally { job = undefined; }
          }
          else {
            const result = url.pathname === '/review-character' ? saveCharacter(campaign, id, input)
              : url.pathname === '/review-annotations' ? saveAnnotations(campaign, id, input) : saveCorrection(campaign, id, input);
            try { writeCorrectedTranscript(campaign, id); }
            catch { throw new Error('Modification enregistrée. Ouvre Texte corrigé pour réessayer la mise à jour de l’export.'); }
            json(result);
          }
        } else res.writeHead(404).end();
      } else if (req.method === 'GET' && url.pathname === '/transcript-corrige') {
        const campaign = url.searchParams.get('campaign') ?? '';
        if (!profiles.has(campaign)) throw new Error('Campagne indisponible');
        const { text, included, excluded } = writeCorrectedTranscript(campaign, url.searchParams.get('id') ?? '');
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="' + correctedTranscriptFile + '"',
          'X-Transcript-Included': included,
          'X-Transcript-Excluded': excluded,
        }).end(text);
      } else if (req.method === 'GET' && url.pathname === '/transcript') {
        const campaign = url.searchParams.get('campaign') ?? '';
        if (!profiles.has(campaign)) throw new Error('Campagne indisponible');
        const content = await transcript(campaign, url.searchParams.get('id') ?? '');
        res.setHeader('Content-Type','text/plain; charset=utf-8');
        res.end(content);
      } else if (req.method === 'GET' && ['/sessions','/summary'].includes(url.pathname)) {
        if (!profile || url.searchParams.get('campaign') !== selected) throw new Error('Choisis la campagne');
        const id = url.searchParams.get('id') ?? '';
        if (url.pathname === '/sessions') json(await sessionList(selected));
        else json(await sessionSummary(selected,id));
      } else if (req.method === 'GET' && url.pathname === '/channels') {
        if (!profile || (url.searchParams.has('campaign') && url.searchParams.get('campaign') !== selected)) {
          throw new Error('Choisis la campagne');
        }
        const current = campaigns().find(c => c.id === selected);
        if (current?.needsSetup) throw new Error('Configurer le bot ' + current.bot + '.');
        const { allowed } = profile;
        const config = readVoiceConfig(profile.path, choices.get(selected));
        const token = discordToken(config.tokenEnv);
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
          } else if (command === 'select-whisper') {
            if (session?.snapshot().phase === 'Traitement local') throw new Error('Une transcription est en cours.');
            const file = saveWhisperModel(profile.path, campaign, url.searchParams.get('model') ?? '');
            const target = campaignProfile(file);
            if (!target) throw new Error('Profil indisponible.');
            profiles.set(campaign, target);
          } else if (command === 'select-bot') {
            if (session) throw new Error('Quitte le salon avant de changer de bot.');
            const bot = url.searchParams.get('bot');
            if (!bot || !profile.config.choices.some(item => item.id === bot)) throw new Error('Bot indisponible.');
            choices.set(selected, bot);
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
            session = await record(path, id, result => { session = undefined; channel = ''; message = result; }, choices.get(selected));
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
      json({ error: error instanceof Error ? error.message : 'Commande impossible',
        field: error instanceof CampaignSetupError ? error.field : undefined });
    }
  });
  try {
    await new Promise<void>((ok, fail) => {
      server.once('error', fail);
      server.listen(port, '127.0.0.1', ok);
    });
  } catch (error) {
    if (!open || (error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    const existing = 'http://127.0.0.1:' + port;
    try {
      const reply = await fetch(existing + '/desktop/status', { signal: AbortSignal.timeout(2000) });
      if (reply.ok && await reply.json() === desktopService) {
        const reopened = await fetch(existing + '/desktop/open', {
          method: 'POST', headers: { origin: existing }, signal: AbortSignal.timeout(2500),
        });
        if (reopened.ok) return;
      }
    } catch { /* The port may belong to another application. */ }
    throw new Error('Le port de régie est déjà utilisé. Ouvre ' + existing + ' ou règle RPG_PANEL_PORT.', { cause: error });
  }
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Adresse locale indisponible');
  origin = 'http://127.0.0.1:' + address.port;
  console.log('Interface locale : ' + origin);
  const dice = startDiceBots([...profiles.values()].map(profile => profile.path), campaign => {
    if (campaign !== selected) return null;
    const capture = session?.snapshot();
    return capture && capture.phase !== 'Traitement local' && capture.phase !== 'Échec du traitement' ? capture.id : null;
  }, open);
  server.once('close', dice.stop);
  if (open) {
    try { await openWindow(); }
    catch {
      const windows = process.platform === 'win32';
      const child = spawn(windows ? 'rundll32.exe' : 'xdg-open',
        windows ? ['url.dll,FileProtocolHandler', origin] : [origin], { detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', () => console.log('Ouvre le lien affiché ci-dessus.'));
      child.unref();
    }
  }
  return { origin, server };
}
