import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ActivityType, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Client, Events, GatewayIntentBits, PermissionFlagsBits, UserSelectMenuBuilder } from 'discord.js';
import { joinVoiceChannel, VoiceConnectionStatus as Status } from '@discordjs/voice';
import type { VoiceControls } from './controls.js';
import { discordToken, readVoiceConfig } from './config.js';
import { Session } from './session.js';
import { processInBackground } from './process.js';
import { campaignParticipants } from './participants.js';
import { startLevelMeter } from './levels.js';
import { ambiance } from './ambiance.js';

export async function record(path: string, selected?: string, onClose?: (message: string) => void, bot?: string): Promise<VoiceControls> {
  const c = readVoiceConfig(path, bot);
  const oral = c.consentMode === 'oral';
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(c.campaign ?? '') ||
      !/^RPG_DISCORD_TOKEN_[A-Z0-9_]+$/.test(c.tokenEnv ?? '') ||
      (c.excludedParticipantIds !== undefined && (!Array.isArray(c.excludedParticipantIds) ||
        !c.excludedParticipantIds.every(id => typeof id === 'string' && /^\d{17,20}$/.test(id)))) ||
      ![undefined, 'discord', 'oral'].includes(c.consentMode) ||
      ![c.applicationId, c.guildId, c.channelId, c.operatorId].every(id => typeof id === 'string' && /^\d{17,20}$/.test(id))) {
    throw new Error('Configuration vocale invalide');
  }
  if (selected) {
    if (!c.channels.voice.includes(selected)) throw new Error('Salon non autorisé');
    c.channelId = selected;
  }
  const token = discordToken(c.tokenEnv);
  if (!token) throw new Error('Renseigner la variable locale ' + c.tokenEnv);
  let campaignRoster: ReturnType<typeof campaignParticipants> = new Map();
  const refreshParticipants = () => {
    try { campaignRoster = campaignParticipants(c.campaign); }
    catch { console.warn('Rôles de campagne indisponibles pour le graphique de participation.'); }
  };
  refreshParticipants();
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
  let abortSetup: (() => void) | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      client.once(Events.ClientReady, () => resolve());
      client.login(token).catch(reject);
    });
    if (client.user?.id !== c.applicationId) throw new Error('Le token appartient à une autre application');
    const channel = await client.channels.fetch(c.channelId);
    if (channel?.type !== ChannelType.GuildVoice || channel.guildId !== c.guildId) throw new Error('Salon vocal non autorisé');
    if (channel.guild.members.me?.voice.channelId) throw new Error('Ce bot est déjà en vocal.');
    const statusChannel = channel;
    const guild = channel.guild;
    const sessionId = randomUUID();

    const connection = joinVoiceChannel({ channelId: channel.id, guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator, selfDeaf: true, selfMute: true, daveEncryption: true });
    abortSetup = () => { if (connection.state.status !== Status.Destroyed) connection.destroy(); };
    const session = new Session(join('data', c.campaign, sessionId), () => {
      for (const stream of connection.receiver.subscriptions.values()) stream.destroy();
    });
    const configuredLevel = c.voiceActivityThresholdDb;
    const levelThresholdDb = typeof configuredLevel === 'number' && configuredLevel >= -90 && configuredLevel <= 0
      ? configuredLevel : -45;
    let levelMeter: ReturnType<typeof startLevelMeter> | undefined;
    for (const id of c.excludedParticipantIds ?? []) {
      session.excluded.add(id);
      session.event('sélection-piste', { id, incluse: false });
    }
    let stopped = false;
    let stopPending = false;
    let retryAvailable = false;
    let finalMessage = 'Session terminée';
    let refresh = () => {};
    let requestedDeaf = true;
    let requestedMute = true;
    const playback = ambiance(connection, syncVoiceFlags, diagnostics => {
      try { session.event('diffusion-ambiance', diagnostics); }
      catch { console.warn('Le diagnostic de diffusion n’a pas pu être enregistré.'); }
    });
    function syncVoiceFlags() {
      if (stopped || stopPending || connection.state.status !== Status.Ready) return;
      const deaf = !session.recording;
      const mute = !playback.active;
      if (requestedDeaf === deaf && requestedMute === mute) return;
      requestedDeaf = deaf;
      requestedMute = mute;
      if (!connection.rejoin({ channelId: c.channelId, selfDeaf: deaf, selfMute: mute })) failure();
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      playback.stop();
      try { session.pause('arrêt'); }
      finally {
        void levelMeter?.close().catch(() => undefined);
        if (connection.state.status !== Status.Destroyed) connection.destroy();
        process.off('SIGINT', shutdown);
        process.off('SIGTERM', shutdown);
        client.destroy();
        onClose?.(finalMessage);
      }
    }
    function failure() {
      console.error('Incident de capture ou de signalisation. Session arrêtée.');
      finalMessage = 'Incident Discord ou audio. Capture arrêtée.';
      if (!onClose) process.exitCode = 1;
      stop();
    }
    const announce = (message: string) => channel.send(message).catch(failure);
    const playerNames = new Map<string, string>();
    const roster = () => {
      const states = [...guild.voiceStates.cache.values()].filter(s => s.channelId === c.channelId && s.id !== c.applicationId);
      for (const state of states) {
        const member = state.member;
        if (member?.user.bot) playerNames.delete(state.id);
        else playerNames.set(state.id, member?.displayName ?? playerNames.get(state.id) ?? 'Participant');
      }
      session.roster(states.map(s => s.id));
    };
    const voiceConnected = () => !stopped && client.isReady() && guild.available &&
      guild.members.me?.voice.channelId === c.channelId && connection.state.status === Status.Ready;
    const available = () => voiceConnected() && Boolean(connection.voicePrivacyCode);
    function playbackWaitReason() {
      if (stopPending) return 'Session vocale terminée.';
      if (!voiceConnected()) return 'Connexion du bot au salon vocal en cours…';
      if (connection.voicePrivacyCode) return null;
      return session.members.size ? 'En attente du chiffrement vocal Discord…' :
        'Le bot est seul dans le salon. Rejoins-le pour lancer la diffusion.';
    }
    function interrupt(reason: string) {
      if (stopped || stopPending) return;
      session.pause(reason);
      playback.stop();
      session.consents.clear();
      refresh();
      void announce('Capture suspendue. ' + reason + (oral ? '. Reprise manuelle par le responsable.' : '. Chaque participant doit redonner son accord.'));
    }
    client.on(Events.VoiceStateUpdate, (before, after) => {
      if (after.id === c.applicationId && after.serverMute) playback.stop();
      if (stopPending || before.guild.id !== guild.id || before.channelId === after.channelId ||
          (before.channelId !== channel.id && after.channelId !== channel.id)) return;
      if (after.id === c.applicationId && before.channelId === channel.id) {
        interrupt('Le bot a quitté le salon autorisé');
        return;
      }
      const wasRecording = session.recording;
      roster();
      if (after.channelId === channel.id && session.recording) follow(after.id);
      if (before.channelId === channel.id) connection.receiver.subscriptions.get(after.id)?.destroy();
      refresh();
      if (wasRecording && !session.recording) void announce('Capture suspendue. Un refus est toujours actif.');
    });
    client.on(Events.ShardDisconnect, () => interrupt('Connexion Discord interrompue'));
    client.on(Events.GuildUnavailable, g => { if (g.id === guild.id) interrupt('Serveur indisponible'); });
    connection.on('stateChange', (before, after) => {
      if (stopped || stopPending || before.status === after.status) return;
      if (before.status === Status.Ready) interrupt('Connexion vocale interrompue');
      if (after.status === Status.Ready) {
        requestedDeaf = connection.joinConfig.selfDeaf ?? true;
        requestedMute = connection.joinConfig.selfMute ?? true;
        roster(); refresh(); void announce('Connexion vocale prête. Capture en pause.');
      }
      if (after.status === Status.Disconnected) {
        setTimeout(() => {
          if (!stopped && connection.state.status === Status.Disconnected &&
              (connection.rejoinAttempts >= 3 || !connection.rejoin({ channelId: c.channelId, selfDeaf: true, selfMute: true }))) failure();
        }, 5000).unref();
      }
    });
    connection.on('error', failure);
    function subscribe(id: string) {
      if (session.excluded.has(id)) return;
      const existing = connection.receiver.subscriptions.get(id);
      if (existing) {
        if (existing.destroyed) existing.once('close', () => {
          if (session.recording && session.members.has(id) && session.consents.has(id)) subscribe(id);
        });
        return;
      }
      const stream = connection.receiver.subscribe(id);
      stream.on('error', failure);
      stream.on('data', (packet: Buffer) => {
        if (!session.recording || stream.destroyed) return;
        try {
          if (!available()) { interrupt('État vocal ou DAVE indisponible'); return; }
          const at = session.packet(id, packet);
          if (at !== undefined) levelMeter?.observe(id, packet, at, session.revision);
        } catch { failure(); }
      });
    }
    function follow(id: string) {
      const name = guild.voiceStates.cache.get(id)?.member?.displayName;
      if (name) session.event('locuteur', { id, nom: name });
      subscribe(id);
    }
    const actions = [
      ['yes', oral ? 'Annuler mon refus' : 'Je consens', ButtonStyle.Success], ['no', 'Retirer / refuser', ButtonStyle.Danger],
      ['start', 'Démarrer / reprendre', ButtonStyle.Primary], ['pause', 'Pause', ButtonStyle.Secondary],
      ['stop', 'Terminer', ButtonStyle.Secondary],
    ] as const;
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(actions.map(([key, label, style]) =>
      new ButtonBuilder().setCustomId(sessionId + ':' + key).setLabel(label).setStyle(style)));
    let progress = 'Export des pistes';
    async function finishProcessing() {
      try {
        progress = 'Export des pistes';
        await processInBackground(path, sessionId, stage => { progress = stage; });
      } catch (error) {
        console.error('Échec du traitement local', error);
        retryAvailable = true;
        refresh();
        const retry = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder()
          .setCustomId(sessionId + ':retry').setLabel('Relancer le traitement').setStyle(ButtonStyle.Primary));
        await statusChannel.send({ content: 'Le traitement local a échoué. Les pistes sont conservées. Le responsable peut relancer après correction.', components: [retry] });
        return;
      }
      finalMessage = 'Transcription prête sur le PC';
      await statusChannel.send(`Transcription prête sur le PC : \`${session.directory}/transcript.txt\` (JSON dans le même dossier).`);
      stop();
    }
    abortSetup = stop;
    roster();
    const components: (typeof row | ActionRowBuilder<UserSelectMenuBuilder>)[] = [row];
    if (!oral && c.playbackTest === true) {
      components.push(new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder()
        .setCustomId(sessionId + ':playback').setPlaceholder('Autoriser la piste du bot de lecture')));
    }
    const instructions = oral ? 'Le responsable démarre sur la base des accords oraux déjà reçus. Les arrivées et les départs laissent la prise en cours. Le bouton Refuser suspend la capture.' : 'Chaque participant peut refuser ou retirer son accord. Le responsable lance la prise après accord unanime.';
    const idle = '⏸️ En pause · aucune voix enregistrée';
    const panel = await channel.send({ content: idle + '\n' + instructions, components });
    let last = '';
    let edits = Promise.resolve();
    refresh = () => {
      syncVoiceFlags();
      const label = stopPending ? '⏹️ Capture terminée' : session.recording ? '🔴 ENREGISTREMENT EN COURS' : idle;
      if (label === last || stopped) return;
      last = label;
      client.user?.setPresence({ activities: [{ name: 'Régie vocale', state: label, type: ActivityType.Custom }] });
      edits = edits.then(async () => {
        await panel.edit({ content: label + (stopPending ? '' : '\n' + instructions), components: stopPending ? [] : components });
      }).catch(failure);
    };
    refresh();
    async function shutdown() {
      if (!stopPending) {
        stopPending = true;
        session.pause('arrêt');
        refresh();
        await edits;
      }
      stop();
    }
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    let starting = false;
    const canStart = () => !stopPending && available() && session.members.has(c.operatorId) &&
      (oral ? session.oralConsentAvailable : session.unanimous) && !session.recording;
    const controls: VoiceControls = {
      ambiance: {
        status() {
          const reason = playbackWaitReason();
          return { ready: !reason, reason, channel: channel.name, session: sessionId, diffusion: playback.diagnostics };
        },
        start() {
          const reason = playbackWaitReason();
          if (reason) throw new Error(reason);
          if (!guild.members.me?.permissionsIn(channel).has(PermissionFlagsBits.Speak) || guild.members.me.voice.serverMute) {
            throw new Error('Le bot doit avoir la permission Parler dans ce salon et être autorisé à prendre la parole.');
          }
          return playback.start();
        },
        stop: playback.stop,
        append: playback.append,
      },
      refreshParticipants,
      snapshot: () => ({
        id: sessionId, progress: stopPending ? progress : undefined,
        phase: stopPending ? (retryAvailable ? 'Échec du traitement' : 'Traitement local') :
          session.recording ? 'Enregistrement' : available() ? 'En pause' : 'Connexion vocale',
        canStart: !starting && canStart(), seconds: session.seconds,
        levelThresholdDb, levelUnavailable: session.recording && !levelMeter?.available,
        participation: [...playerNames].flatMap(([id, name]) => {
          const activityMs = levelMeter?.get(id)?.activityMs ?? 0;
          const included = session.members.has(id) && !session.excluded.has(id);
          return included || activityMs > 0 ? [{ id, name, activityMs, gameMaster: campaignRoster.get(id)?.role === 'mj' }] : [];
        }),
        participants: [...session.members].map(id => {
          const track = session.received.get(id);
          const level = levelMeter?.get(id);
          const active = session.activeRecently(id);
          return { id, included: !session.excluded.has(id), name: guild.voiceStates.cache.get(id)?.member?.displayName ?? 'Participant',
            bytes: track?.bytes ?? 0, activityMs: level?.activityMs ?? 0, active, characterProfile: campaignRoster.get(id),
            lastPacketAgoMs: track ? Math.max(0, Math.round(performance.now() - track.last)) : null,
            aboveThreshold: active && level?.revision === session.revision && performance.now() - level.at < 1000 };
        }),
      }),
      async action(command, participant) {
        if (stopped) throw new Error('Session fermée');
        if (command === 'retry' && retryAvailable) {
          retryAvailable = false;
          void finishProcessing().catch(failure);
          return;
        }
        if (stopPending) throw new Error('Session déjà terminée');
        if (command === 'mark') { session.mark(participant ?? ''); return; }
        roster();
        if (command === 'include' || command === 'exclude') {
          if (!participant) throw new Error('Choisis un participant');
          session.selectTrack(participant, command === 'include');
          if (command === 'exclude') connection.receiver.subscriptions.get(participant)?.destroy();
          else if (session.recording && session.consents.has(participant)) follow(participant);
          return;
        }
        if (command === 'start') {
          if (starting || !canStart()) throw new Error('Le responsable doit être présent, DAVE prêt et les accords obtenus.');
          starting = true;
          const revision = session.revision;
          try {
            await channel.send('Démarrage demandé. Les voix vont être enregistrées.');
            roster();
            if (revision !== session.revision || !canStart()) throw new Error('Démarrage annulé. Vérifiez le salon et les accords.');
          } finally { starting = false; }
          for (const member of session.members) follow(member);
          session.start(oral ? c.operatorId : undefined);
          if (!levelMeter) {
            try { levelMeter = startLevelMeter(levelThresholdDb); }
            catch { console.warn('Mesure du niveau audio indisponible.'); }
          }
          session.event('dave', { privacyCodePresent: true });
          refresh();
          await edits;
        } else if (command === 'pause') {
          session.pause('pause manuelle');
          refresh();
          await edits;
        } else if (command === 'stop') {
          stopPending = true;
          session.pause('fin demandée');
          playback.stop();
          refresh();
          connection.destroy();
          await edits;
          if (!readdirSync(session.directory).some(name => /^\d{17,20}\.packets$/.test(name))) {
            finalMessage = 'Session terminée sans piste audio';
            await announce(finalMessage);
            stop();
          } else {
            await announce('⏹️ Capture terminée. Transcription en cours sur le PC.');
            void finishProcessing().catch(failure);
          }
        } else throw new Error('Commande inconnue');
      },
    };
    client.on(Events.InteractionCreate, async interaction => {
      if ((!interaction.isButton() && !interaction.isUserSelectMenu()) || interaction.channelId !== channel.id || interaction.guildId !== guild.id ||
          !interaction.customId.startsWith(sessionId + ':') || stopped) return;
      try {
        const id = interaction.user.id;
        const action = interaction.customId.split(':')[1];
        if (stopPending) {
          if (action === 'retry' && retryAvailable && id === c.operatorId) {
            retryAvailable = false;
            await interaction.reply('Reprise du traitement local.').catch(() => console.error('Annonce de reprise non livrée'));
            await finishProcessing();
          } else {
            await interaction.reply({ content: 'Capture terminée. Seul le responsable peut relancer un traitement en échec.', ephemeral: true });
          }
          return;
        }
        roster();
        if (!session.members.has(id)) { await interaction.reply({ content: 'Rejoins le salon vocal.', ephemeral: true }); return; }
        if (interaction.isUserSelectMenu()) {
          const target = interaction.users.first();
          const accepted = !oral && c.playbackTest === true && action === 'playback' && target &&
            session.authorizePlayback(id, c.operatorId, target);
          await interaction.reply(accepted
            ? `Piste de test autorisée pour le bot ${target.username}.`
            : { content: 'Le responsable peut autoriser un bot présent dans le salon pendant une pause.', ephemeral: true });
          return;
        }
        if (action === 'yes' || action === 'no') {
          session.consent(id, action === 'yes');
          if (action === 'yes' && session.recording) follow(id);
          refresh();
          await interaction.reply(action === 'yes' ? 'Accord enregistré.' : 'Consentement retiré. Capture suspendue.');
        } else if (action === 'pause' && id === c.operatorId) {
          session.pause('pause manuelle');
          refresh();
          await interaction.reply('Capture en pause.');
        } else if (id !== c.operatorId) {
          await interaction.reply({ content: 'Commande réservée au responsable.', ephemeral: true });
        } else if (action === 'stop') {
          await interaction.deferReply({ ephemeral: true });
          try { await controls.action('stop'); await interaction.editReply('Capture terminée.').catch(() => {}); }
          catch (error) { await interaction.editReply(error instanceof Error ? error.message : 'Session fermée').catch(() => {}); }
        } else if (action === 'start') {
          await interaction.deferReply({ ephemeral: true });
          try { await controls.action('start'); await interaction.editReply('Capture démarrée.'); }
          catch (error) { await interaction.editReply(error instanceof Error ? error.message : 'Démarrage impossible'); }
        }
      } catch { failure(); }
    });
    if (stopped) throw new Error('Connexion interrompue pendant la préparation');
    console.log('Session vocale', session.directory);
    return controls;
  } catch (error) {
    abortSetup?.();
    client.destroy();
    throw error;
  }
}
