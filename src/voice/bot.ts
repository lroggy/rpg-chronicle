import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Client, Events, GatewayIntentBits, UserSelectMenuBuilder } from 'discord.js';
import { joinVoiceChannel, VoiceConnectionStatus as Status } from '@discordjs/voice';
import { Session } from './session.js';

interface Config {
  campaign: string;
  applicationId: string;
  guildId: string;
  channelId: string;
  operatorId: string;
  tokenEnv: string;
  playbackTest?: boolean;
  consentMode?: 'discord' | 'oral';
}

export async function record(path: string) {
  const c: Config = JSON.parse(readFileSync(path, 'utf8'));
  const oral = c.consentMode === 'oral';
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(c.campaign ?? '') ||
      !/^RPG_DISCORD_TOKEN_[A-Z0-9_]+$/.test(c.tokenEnv ?? '') ||
      ![undefined, 'discord', 'oral'].includes(c.consentMode) ||
      ![c.applicationId, c.guildId, c.channelId, c.operatorId].every(id => typeof id === 'string' && /^\d{17,20}$/.test(id))) {
    throw new Error('Configuration vocale invalide');
  }
  const token = process.env[c.tokenEnv];
  if (!token) throw new Error('Renseigner la variable locale ' + c.tokenEnv);
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
  try {
    await new Promise<void>((resolve, reject) => {
      client.once(Events.ClientReady, () => resolve());
      client.login(token).catch(reject);
    });
    if (client.user?.id !== c.applicationId) throw new Error('Le token appartient à une autre application');
    const channel = await client.channels.fetch(c.channelId);
    if (channel?.type !== ChannelType.GuildVoice || channel.guildId !== c.guildId) throw new Error('Salon vocal non autorisé');
    const guild = channel.guild;
    const sessionId = randomUUID();

    const connection = joinVoiceChannel({ channelId: channel.id, guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator, selfDeaf: false, selfMute: true, daveEncryption: true });
    const session = new Session(join('data', c.campaign, sessionId), () => {
      for (const stream of connection.receiver.subscriptions.values()) stream.destroy();
    });
    let stopped = false;
    function stop() {
      if (stopped) return;
      stopped = true;
      try { session.pause('arrêt'); }
      finally {
        if (connection.state.status !== Status.Destroyed) connection.destroy();
        client.destroy();
      }
    }
    function failure() {
      console.error('Incident de capture ou de signalisation. Session arrêtée.');
      process.exitCode = 1;
      stop();
    }
    const announce = (message: string) => channel.send(message).catch(failure);
    const roster = () => session.roster(guild.voiceStates.cache.filter(s => s.channelId === c.channelId && s.id !== c.applicationId).keys());
    const available = () => !stopped && client.isReady() && guild.available && guild.members.me?.voice.channelId === c.channelId &&
      connection.state.status === Status.Ready && Boolean(connection.voicePrivacyCode);
    function interrupt(reason: string) {
      if (stopped) return;
      session.pause(reason);
      session.consents.clear();
      void announce('Capture suspendue. ' + reason + (oral ? '. Reprise manuelle par le responsable.' : '. Chaque participant doit redonner son accord.'));
    }
    client.on(Events.VoiceStateUpdate, (before, after) => {
      if (before.guild.id !== guild.id || before.channelId === after.channelId ||
          (before.channelId !== channel.id && after.channelId !== channel.id)) return;
      if (after.id === c.applicationId && before.channelId === channel.id) {
        interrupt('Le bot a quitté le salon autorisé');
        return;
      }
      roster();
      void announce('Composition du salon modifiée. Capture en pause.');
    });
    client.on(Events.ShardDisconnect, () => interrupt('Connexion Discord interrompue'));
    client.on(Events.GuildUnavailable, g => { if (g.id === guild.id) interrupt('Serveur indisponible'); });
    connection.on('stateChange', (before, after) => {
      if (stopped || before.status === after.status) return;
      if (before.status === Status.Ready) interrupt('Connexion vocale interrompue');
      if (after.status === Status.Ready) { roster(); void announce('Connexion vocale prête. Capture en pause.'); }
      if (after.status === Status.Disconnected) {
        setTimeout(() => {
          if (!stopped && connection.state.status === Status.Disconnected &&
              (connection.rejoinAttempts >= 3 || !connection.rejoin())) failure();
        }, 5000).unref();
      }
    });
    connection.on('error', failure);
    function subscribe(id: string) {
      if (connection.receiver.subscriptions.has(id)) return;
      const stream = connection.receiver.subscribe(id);
      stream.on('error', failure);
      stream.on('data', (packet: Buffer) => {
        if (!session.recording || stream.destroyed) return;
        try {
          if (!available()) { interrupt('État vocal ou DAVE indisponible'); return; }
          session.packet(id, packet);
        } catch { failure(); }
      });
    }
    const actions = [
      ['yes', oral ? 'Annuler mon refus' : 'Je consens', ButtonStyle.Success], ['no', 'Retirer / refuser', ButtonStyle.Danger],
      ['start', 'Démarrer / reprendre', ButtonStyle.Primary], ['pause', 'Pause', ButtonStyle.Secondary],
      ['stop', 'Terminer', ButtonStyle.Secondary],
    ] as const;
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(actions.map(([key, label, style]) =>
      new ButtonBuilder().setCustomId(sessionId + ':' + key).setLabel(label).setStyle(style)));
    client.on(Events.InteractionCreate, async interaction => {
      if ((!interaction.isButton() && !interaction.isUserSelectMenu()) || interaction.channelId !== channel.id || interaction.guildId !== guild.id ||
          !interaction.customId.startsWith(sessionId + ':') || stopped) return;
      try {
        roster();
        const id = interaction.user.id;
        const action = interaction.customId.split(':')[1];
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
          await interaction.reply(action === 'yes' ? 'Accord enregistré.' : 'Consentement retiré. Capture suspendue.');
        } else if (action === 'pause') {
          session.pause('pause manuelle');
          await interaction.reply('Capture en pause.');
        } else if (id !== c.operatorId) {
          await interaction.reply({ content: 'Commande réservée au responsable.', ephemeral: true });
        } else if (action === 'stop') {
          stopPending = true;
          session.pause('fin demandée');
          await interaction.reply('Session terminée.');
          stop();
        } else if (action === 'start') {
          const agreementsReady = () => oral ? session.oralConsentAvailable : session.unanimous;
          if (stopPending || !available() || !agreementsReady() || session.recording) {
            await interaction.reply('Démarrage impossible ou capture déjà active. Vérifiez DAVE, la présence du bot et les accords.');
            return;
          }
          const revision = session.revision;
          await interaction.reply('Démarrage de l’enregistrement local de chaque voix.');
          roster();
          if (revision !== session.revision || !available() || !agreementsReady() || stopPending) {
            await announce('Démarrage annulé. Capture suspendue.');
            return;
          }
          for (const member of session.members) subscribe(member);
          session.start(oral ? id : undefined);
          session.event('dave', { privacyCodePresent: true });
        }
      } catch { failure(); }
    });
    let stopPending = false;
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    roster();
    const components: (typeof row | ActionRowBuilder<UserSelectMenuBuilder>)[] = [row];
    if (!oral && c.playbackTest === true) {
      components.push(new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder()
        .setCustomId(sessionId + ':playback').setPlaceholder('Autoriser la piste du bot de lecture')));
    }
    const instructions = oral ? 'Le responsable démarre sur la base des accords oraux déjà reçus. Chaque personne peut suspendre la capture ou retirer son accord.' : 'Chaque participant peut refuser, retirer son accord ou suspendre la capture. Le responsable lance la prise après accord unanime.';
    await channel.send({ content: 'Capture en pause. Ce test enregistre une piste locale par personne. ' + instructions, components });
    console.log('Session de test', session.directory);
  } catch (error) {
    client.destroy();
    throw error;
  }
}
