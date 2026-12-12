import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { ChannelType, REST, Routes, type APIChannel } from 'discord.js';
import { discordToken, discordTokensPath, genericProfilePath, readVoiceConfig, storedDiscordTokens } from './config.js';
import { campaignDirectory, campaignFileName, canonicalCampaign, existingCampaignProfile, jsonProfile, writeProfile } from '../campaign/profile.js';
import { campaignParticipants } from './participants.js';

type Input = { campaign?: unknown; displayName?: unknown; guildId?: unknown; channelId?: unknown;
  operatorId?: unknown; applicationId?: unknown; niloApplicationId?: unknown; botName?: unknown; token?: unknown; discordBot?: unknown };

export class CampaignSetupError extends Error {
  constructor(message: string, readonly field: string) { super(message); }
}

function label(value: unknown, max: number) {
  if (typeof value !== 'string' || value.length > max || /\p{Cc}/u.test(value)) throw new Error('Libellé invalide.');
  return value.trim();
}

function discordId(value: unknown, field: string, description: string) {
  if (typeof value !== 'string' || !/^\d{17,20}$/.test(value.trim())) {
    throw new CampaignSetupError('Renseigne l’identifiant numérique ' + description + '.', field);
  }
  return value.trim();
}

function campaignIdentifier(value: unknown) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,40}$/.test(value.trim())) {
    throw new CampaignSetupError('Utilise un identifiant de campagne comme ma-campagne.', 'campaign');
  }
  return value.trim();
}

function dedicatedTokenEnv(campaign: string) {
  return 'RPG_DISCORD_TOKEN_CAMPAGNE_' + campaign.toUpperCase().replaceAll('-', '_');
}

function botToken(value: unknown) {
  const token = typeof value === 'string' ? value.trim() : '';
  if ((value !== undefined && typeof value !== 'string') || token.length > 256 || (token && !/^[\w.-]+$/.test(token))) {
    throw new CampaignSetupError('Format de jeton Discord invalide.', 'token');
  }
  return token;
}

export async function setupVoiceChannels(input: Input, niloProfile: string, rest = new REST({ timeout: 6000, retries: 0 })) {
  const generic = input?.campaign === 'generique';
  const dedicated = !generic && input?.discordBot === 'campaign';
  const nilo = readVoiceConfig(niloProfile, 'nilo');
  const guild = discordId(input.guildId, 'guildId', 'du serveur');
  const application = dedicated ? discordId(input.applicationId, 'applicationId', 'de l’application Discord') :
    generic && input.niloApplicationId ? discordId(input.niloApplicationId, 'niloApplicationId', 'de l’application Nilo') : nilo.applicationId;
  const tokenField = dedicated || generic ? 'token' : 'discordBot';
  const token = (dedicated || generic ? botToken(input.token) : '') ||
    discordToken(dedicated ? dedicatedTokenEnv(campaignIdentifier(input.campaign)) : nilo.tokenEnv);
  if (!token) throw new CampaignSetupError(dedicated || generic ? 'Renseigne le jeton du bot.' :
    'Configure Nilo pour charger les salons vocaux.', tokenField);
  rest.setToken(token);
  let actualApplication: { id: string };
  try { actualApplication = await rest.get(Routes.currentApplication()) as { id: string }; }
  catch {
    throw new CampaignSetupError('Discord n’a pas pu identifier le bot. Vérifie sa connexion et son jeton.', tokenField);
  }
  if (actualApplication.id !== application) throw new CampaignSetupError('Ce jeton correspond à une autre application Discord.',
    dedicated ? 'applicationId' : generic ? 'niloApplicationId' : 'discordBot');
  let channels: APIChannel[];
  try { channels = await rest.get(Routes.guildChannels(guild)) as APIChannel[]; }
  catch {
    throw new CampaignSetupError('Impossible de lire les salons de ce serveur. Vérifie l’identifiant et ajoute le bot au serveur.', 'guildId');
  }
  return channels.filter(channel => channel.type === ChannelType.GuildVoice)
    .sort((a,b) => a.position - b.position || a.name.localeCompare(b.name))
    .map(channel => ({ id: channel.id, name: channel.name }));
}

export function saveCampaignSetup(input: Input) {
  const campaign = campaignIdentifier(input?.campaign);
  const generic = campaign === 'generique';
  const bot = generic ? 'nilo' : input.discordBot;
  if (bot !== 'nilo' && bot !== 'campaign') throw new Error('Choisis le bot.');
  const folder = campaignDirectory(campaign);
  const file = resolve(folder, campaignFileName);
  for (const dir of [resolve('local'), resolve('local', 'campaigns'), folder, file]) {
    if (existsSync(dir) && realpathSync(dir) !== dir) throw new Error('Configuration indirecte.');
  }
  const existing = existingCampaignProfile(folder);
  if (!generic && existing) throw new CampaignSetupError('Cet identifiant de campagne est déjà utilisé.', 'campaign');
  const previous = generic ? jsonProfile(existing ?? genericProfilePath) : {};
  const defaults = canonicalCampaign(previous);
  const tokenEnv = bot === 'nilo' ? 'RPG_DISCORD_TOKEN_GENERIC' : dedicatedTokenEnv(campaign);
  const token = botToken(input.token);
  const niloApplicationId = generic && input.niloApplicationId ? discordId(input.niloApplicationId, 'niloApplicationId', 'de l’application Nilo') : undefined;
  const previousNiloId = defaults.niloApplicationId ?? defaults.applicationId;
  if (niloApplicationId && niloApplicationId !== previousNiloId && !token) {
    throw new CampaignSetupError('Renseigne le jeton de cette application Nilo.', 'token');
  }
  if (!token && !discordToken(tokenEnv)) {
    throw new CampaignSetupError(!generic && bot === 'nilo'
      ? 'Ouvre « Configurer Nilo » pour enregistrer son jeton avant de créer la campagne.'
      : 'Renseigne le jeton du bot.', !generic && bot === 'nilo' ? 'discordBot' : 'token');
  }
  const botName = bot === 'campaign' ? label(input.botName, 80) : '';
  if (bot === 'campaign' && !botName) throw new CampaignSetupError('Indique le nom du bot.', 'botName');
  const bots = {
    nilo: { profile: 'nilo', name: 'Nilo' },
    ...(bot === 'campaign' ? { campaign: { name: botName, applicationId: discordId(input.applicationId, 'applicationId', 'de l’application Discord'), tokenEnv } } : {}),
  };
  const config = {
    ...defaults, campaign, displayName: generic ? 'Session générique' : label(input.displayName, 80),
    guildId: discordId(input.guildId, 'guildId', 'du serveur'), operatorId: discordId(input.operatorId, 'operatorId', 'du responsable'),
    channels: { ...defaults.channels, voice: [...new Set([discordId(input.channelId, 'channelId', 'du salon vocal'),
      ...(previous.channelIds ?? defaults.channels.voice.slice(1))])] },
    participants: previous.participants ?? Object.fromEntries(campaignParticipants(campaign)),
    ...(niloApplicationId ? { niloApplicationId } : {}),
    ...(generic && defaults.bots !== undefined ? {} : { bots, defaultBot: bot }),
  };
  if (!config.displayName) throw new CampaignSetupError('Indique le nom de la campagne.', 'displayName');
  mkdirSync(folder, { recursive: true });
  if (token) writeProfile(discordTokensPath(), { ...storedDiscordTokens(), [tokenEnv]: token });
  writeProfile(file, config);
  return { campaign, file };
}
