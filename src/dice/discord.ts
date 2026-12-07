import { readFile } from 'node:fs/promises';
import { ChannelType, Client, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits, RESTJSONErrorCodes,
  type ChatInputCommandInteraction, type ClientApplication, type Message, type ModalSubmitInteraction, type TextChannel } from 'discord.js';
import { discordToken, readVoiceConfig } from '../voice/config.js';
import { commands, help, modal, panelPayload, prefix, rollEmbeds, slashRolls } from './discord-ui.js';
import { parseRoll, roll, RollInputError, rollTypes, type RollFields, type RollType } from './engine.js';
import { panelState, rememberRoll, snowflake } from './history.js';

type Settings = { system: 'knight'; channelId: string; bot?: string; installEmojis?: boolean; emojiIds?: unknown };
type DiceCampaign = { campaignId: string; applicationId: string; tokenEnv: string; guildId: string; channelId: string;
  installEmojis: boolean; emojiIds: Map<number, string> };

export function readDiceConfig(path: string): DiceCampaign | undefined {
  const { dice, selectedBot, enabled } = readVoiceConfig(path);
  if (dice === undefined || enabled === false) return;
  if (!dice || typeof dice !== 'object' || Array.isArray(dice)) throw new Error('Configuration des dés invalide.');
  const settings = dice as Partial<Settings>;
  if (settings.system !== 'knight' || typeof settings.channelId !== 'string' || !snowflake.test(settings.channelId) ||
      (settings.bot !== undefined && typeof settings.bot !== 'string') ||
      (settings.installEmojis !== undefined && typeof settings.installEmojis !== 'boolean')) {
    throw new Error('Configuration des dés Knight invalide.');
  }
  const config = readVoiceConfig(path, settings.bot ?? selectedBot);
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(config.campaign) || ![config.applicationId, config.guildId].every(id => snowflake.test(id))) {
    throw new Error('Identifiants Discord de la campagne de dés invalides.');
  }
  const emojiIds = new Map<number, string>();
  if (settings.emojiIds !== undefined) {
    if (!settings.emojiIds || typeof settings.emojiIds !== 'object' || Array.isArray(settings.emojiIds)) {
      throw new Error('Identifiants des emojis de dés invalides.');
    }
    for (const [face, id] of Object.entries(settings.emojiIds)) {
      if (!/^[1-6]$/.test(face) || typeof id !== 'string' || !snowflake.test(id)) throw new Error('Emoji de dé invalide.');
      emojiIds.set(Number(face), id);
    }
  }
  return { campaignId: config.campaign, applicationId: config.applicationId, tokenEnv: config.tokenEnv,
    guildId: config.guildId, channelId: settings.channelId, installEmojis: settings.installEmojis ?? false, emojiIds };
}

const errorCode = (error: unknown) => (error as { code?: unknown } | null)?.code;
const route = (guildId: string, channelId: string) => guildId + ':' + channelId;
const typeFrom = (value: string) => rollTypes.find(type => type === value);
const noMentions = { parse: [] as [] };

export async function publishPanel(channel: TextChannel, config: DiceCampaign) {
  const state = panelState(config.campaignId, config.applicationId, config.channelId);
  const isPanel = (message: Message) => message.author.id === config.applicationId &&
    message.components.some(row => 'components' in row &&
      row.components.some(component => 'customId' in component && component.customId === prefix + 'test'));
  let panel: Message | undefined;
  const saved = state.read();
  if (saved) {
    const previous = await channel.messages.fetch({ message: saved, force: true }).catch(error => {
      if (errorCode(error) !== RESTJSONErrorCodes.UnknownMessage) throw error;
    });
    if (previous && isPanel(previous)) panel = previous;
  }
  if (!panel) {
    let before: number | undefined;
    do {
      const pins = await channel.messages.fetchPins({ before });
      panel = pins.items.find(item => isPanel(item.message))?.message;
      before = pins.hasMore ? pins.items.at(-1)?.pinnedTimestamp : undefined;
    } while (!panel && before !== undefined);
  }
  if (!panel) panel = (await channel.messages.fetch({ limit: 50 })).find(isPanel);
  const payload = panelPayload();
  panel = panel ? await panel.edit(payload) :
    await channel.send({ ...payload, nonce: config.channelId, enforceNonce: true });
  state.save(panel.id);
  if (!panel.pinned && channel.guild.members.me?.permissionsIn(channel).has(PermissionFlagsBits.PinMessages)) {
    await panel.pin().catch(() => console.warn('Le panneau Knight est publié. Épinglage indisponible.'));
  }
  return panel.url;
}

async function applicationEmojis(application: ClientApplication, install: boolean) {
  const result = new Map<number, string>();
  const existing = await application.emojis.fetch();
  for (let face = 1; face <= 6; face++) {
    const asset = 'knight_d6_' + face;
    const name = face % 2 === 0 ? asset + '_argent' : asset;
    const emoji = existing.find(item => item.name === name);
    if (emoji) result.set(face, emoji.toString());
    else if (install) {
      try {
        const attachment = await readFile(new URL('../../assets/knight-dice/' + asset + '.png', import.meta.url));
        result.set(face, (await application.emojis.create({ name, attachment })).toString());
      } catch { console.warn('Emoji Knight indisponible : ' + name); }
    }
  }
  return result;
}

type RollInteraction = ModalSubmitInteraction | ChatInputCommandInteraction;

async function answer(interaction: RollInteraction, config: DiceCampaign, type: RollType, fields: RollFields,
  activeSession: (campaign: string) => string | null, emojis: Map<number, string>) {
  try {
    const request = parseRoll(type, fields);
    const { event } = rememberRoll({ campaignId: config.campaignId, sessionId: activeSession(config.campaignId),
      discordUserId: interaction.user.id, interactionId: interaction.id,
      timestamp: interaction.createdAt.toISOString() }, () => roll(request));
    await interaction.reply({ embeds: rollEmbeds(event, event.discordUserId, emojis), allowedMentions: noMentions });
  } catch (error) {
    if (errorCode(error) === RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged) return;
    if (!(error instanceof RollInputError)) console.warn('Le jet Knight n’a pas pu être publié ou enregistré.');
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: error instanceof RollInputError ? error.message :
        'Le jet n’a pas pu être affiché. Préviens le responsable si le problème persiste.',
      flags: MessageFlags.Ephemeral }).catch(() => undefined);
    }
  }
}

export function listenToDice(client: Client, configs: DiceCampaign[], activeSession: (campaign: string) => string | null,
  applicationDice: Map<number, string>, panels: Map<string, string>, channelDice = new Map<string, Map<number, string>>()) {
  const routes = new Map(configs.map(config => [route(config.guildId, config.channelId), config]));
  const guilds = new Set(configs.map(config => config.guildId));
  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.guildId || !interaction.channelId || !guilds.has(interaction.guildId)) return;
    const command = interaction.isChatInputCommand() ? interaction.commandName : undefined;
    const action = interaction.isButton() || interaction.isModalSubmit() ? interaction.customId : undefined;
    if (!action?.startsWith(prefix) && command !== 'aide' && !(command && slashRolls.has(command))) return;
    const key = route(interaction.guildId, interaction.channelId);
    const config = routes.get(key);
    if (!config || client.user?.id !== config.applicationId) {
      if (interaction.isChatInputCommand() && interaction.commandGuildId === interaction.guildId) {
        await interaction.reply({ content: 'Utilise les commandes Knight dans le salon des jets configuré.',
          flags: MessageFlags.Ephemeral }).catch(() => undefined);
      }
      return;
    }
    const emojis = new Map([...applicationDice, ...(channelDice.get(key) ?? [])]);
    try {
      if (interaction.isButton()) {
        const selected = interaction.customId.slice(prefix.length);
        const type = typeFrom(selected);
        if (type) await interaction.showModal(modal(type));
        else if (selected === 'help') await interaction.reply({ embeds: [help(interaction.message.url)], flags: MessageFlags.Ephemeral });
      } else if (interaction.isModalSubmit()) {
        const type = interaction.customId.startsWith(prefix + 'modal:') && typeFrom(interaction.customId.slice((prefix + 'modal:').length));
        if (!type) return;
        const field = (name: string) => interaction.fields.fields.has(name) ? interaction.fields.getTextInputValue(name) : null;
        await answer(interaction, config, type, { des: field('des'), od: field('od'), opposition: field('opposition'),
          bonus: field('bonus'), formule: field('formule') }, activeSession, emojis);
      } else if (interaction.isChatInputCommand() && interaction.commandGuildId === interaction.guildId) {
        if (interaction.commandName === 'aide') {
          await interaction.reply({ embeds: [help(panels.get(key))], flags: MessageFlags.Ephemeral });
          return;
        }
        const type = slashRolls.get(interaction.commandName);
        if (!type) return;
        const options = interaction.options;
        const fields = { des: options.getInteger('des'), od: options.getInteger('od'),
          opposition: options.getInteger('opposition'), bonus: options.getInteger('bonus'), formule: options.getString('formule') };
        if ((type === 'free' ? fields.formule : fields.des) === null) await interaction.showModal(modal(type));
        else await answer(interaction, config, type, fields, activeSession, emojis);
      }
    } catch (error) {
      if (errorCode(error) !== RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged) console.warn('Interaction Knight indisponible.');
    }
  });
}

export function startDiceBots(paths: Iterable<string>, activeSession: (campaign: string) => string | null) {
  const groups = new Map<string, DiceCampaign[]>();
  for (const path of paths) {
    try {
      const config = readDiceConfig(path);
      if (!config) continue;
      const group = groups.get(config.applicationId) ?? [];
      if (group.some(item => item.channelId === config.channelId || item.tokenEnv !== config.tokenEnv)) {
        console.warn('Configuration des dés Knight en conflit pour ' + config.campaignId + '.');
        continue;
      }
      group.push(config);
      groups.set(config.applicationId, group);
    } catch { console.warn('Configuration des dés ignorée. Vérifie la section dice du profil de campagne.'); }
  }
  const clients: Client[] = [];
  for (const configs of groups.values()) {
    const { tokenEnv, applicationId } = configs[0];
    let token: string | undefined;
    try { token = discordToken(tokenEnv); }
    catch { console.warn('Impossible de lire les identifiants locaux du bot de dés.'); }
    if (!token) { console.warn('Bot de dés indisponible. Renseigne ' + tokenEnv + '.'); continue; }
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    const emojis = new Map<number, string>();
    const panels = new Map<string, string>();
    const channelDice = new Map<string, Map<number, string>>();
    clients.push(client);
    listenToDice(client, configs, activeSession, emojis, panels, channelDice);
    client.on(Events.Error, () => console.warn('Connexion du bot de dés interrompue.'));
    client.once(Events.ClientReady, async ready => {
      if (ready.user.id !== applicationId) {
        console.warn('Le token du bot de dés Knight appartient à une autre application.');
        client.destroy();
        return;
      }
      const guilds = new Set(configs.map(config => config.guildId));
      const application = applicationEmojis(ready.application, configs.some(config => config.installEmojis))
        .then(items => { for (const [face, emoji] of items) emojis.set(face, emoji); });
      const setup = [
        ...[...guilds].map(async id => {
          const guild = await ready.guilds.fetch(id);
          for (const command of commands) await guild.commands.create(command);
        }),
        ...configs.map(async config => {
          const channel = await ready.channels.fetch(config.channelId);
          if (channel?.type !== ChannelType.GuildText || channel.guildId !== config.guildId) throw new Error('Salon de dés invalide.');
          panels.set(route(config.guildId, channel.id), await publishPanel(channel, config));
        }),
        ...configs.filter(config => config.emojiIds.size).map(async config => {
          await application.catch(() => undefined);
          const guild = await ready.guilds.fetch(config.guildId);
          const guildEmojis = await guild.emojis.fetch();
          const configured = new Map<number, string>();
          for (const [face, id] of config.emojiIds) {
            const emoji = ready.application.emojis.cache.get(id) ?? guildEmojis.get(id);
            if (emoji && emoji.available !== false) configured.set(face, emoji.toString());
          }
          channelDice.set(route(config.guildId, config.channelId), configured);
        }),
        application,
      ];
      const outcomes = await Promise.allSettled(setup);
      if (outcomes.some(item => item.status === 'rejected')) {
        console.warn('Configuration Discord des dés incomplète. Vérifie le salon, les permissions et les emojis.');
      }
    });
    void client.login(token).catch(() => {
      console.warn('Connexion du bot de dés Knight impossible. Vérifie son token et son invitation Discord.');
      client.destroy();
    });
  }
  return () => { for (const client of clients) client.destroy(); };
}
