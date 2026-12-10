import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { discordToken, discordTokensPath, genericProfilePath, storedDiscordTokens } from './config.js';
import { campaignDirectory, campaignFileName, canonicalCampaign, existingCampaignProfile, jsonProfile, writeProfile } from '../campaign/profile.js';
import { campaignParticipants } from './participants.js';

type Input = { campaign?: unknown; displayName?: unknown; guildId?: unknown; channelId?: unknown;
  operatorId?: unknown; applicationId?: unknown; niloApplicationId?: unknown; botName?: unknown; token?: unknown; discordBot?: unknown };

function label(value: unknown, max: number) {
  if (typeof value !== 'string' || value.length > max || /\p{Cc}/u.test(value)) throw new Error('Libellé invalide.');
  return value.trim();
}

function discordId(value: unknown) {
  if (typeof value !== 'string' || !/^\d{17,20}$/.test(value.trim())) throw new Error('Identifiant Discord invalide.');
  return value.trim();
}

export function saveCampaignSetup(input: Input) {
  const campaign = label(input?.campaign, 41);
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Utilise un identifiant de campagne comme ma-campagne.');
  const generic = campaign === 'generique';
  const bot = generic ? 'nilo' : input.discordBot;
  if (bot !== 'nilo' && bot !== 'campaign') throw new Error('Choisis le bot.');
  const folder = campaignDirectory(campaign);
  const file = resolve(folder, campaignFileName);
  for (const dir of [resolve('local'), resolve('local', 'campaigns'), folder, file]) {
    if (existsSync(dir) && realpathSync(dir) !== dir) throw new Error('Configuration indirecte.');
  }
  const existing = existingCampaignProfile(folder);
  if (!generic && existing) throw new Error('Cette campagne existe déjà.');
  const previous = generic ? jsonProfile(existing ?? genericProfilePath) : {};
  const defaults = canonicalCampaign(previous);
  const tokenEnv = bot === 'nilo' ? 'RPG_DISCORD_TOKEN_GENERIC' : 'RPG_DISCORD_TOKEN_CAMPAGNE_' + campaign.toUpperCase().replaceAll('-', '_');
  const token = label(input.token ?? '', 256);
  if (token && !/^[\w.-]+$/.test(token)) throw new Error('Format de jeton Discord invalide.');
  const niloApplicationId = generic && input.niloApplicationId ? discordId(input.niloApplicationId) : undefined;
  const previousNiloId = defaults.niloApplicationId ?? defaults.applicationId;
  if (niloApplicationId && niloApplicationId !== previousNiloId && !token) throw new Error('Renseigne le jeton de cette application Nilo.');
  if (!token && !discordToken(tokenEnv)) throw new Error('Renseigne le jeton du bot.');
  const botName = bot === 'campaign' ? label(input.botName, 80) : '';
  if (bot === 'campaign' && !botName) throw new Error('Indique le nom du bot.');
  const bots = {
    nilo: { profile: 'nilo', name: 'Nilo' },
    ...(bot === 'campaign' ? { campaign: { name: botName, applicationId: discordId(input.applicationId), tokenEnv } } : {}),
  };
  const config = {
    ...defaults, campaign, displayName: generic ? 'Session générique' : label(input.displayName, 80),
    guildId: discordId(input.guildId), operatorId: discordId(input.operatorId),
    channels: { ...defaults.channels, voice: [...new Set([discordId(input.channelId), ...(previous.channelIds ?? defaults.channels.voice.slice(1))])] },
    participants: previous.participants ?? Object.fromEntries(campaignParticipants(campaign)),
    ...(niloApplicationId ? { niloApplicationId } : {}),
    ...(generic && defaults.bots !== undefined ? {} : { bots, defaultBot: bot }),
  };
  if (!config.displayName) throw new Error('Indique le nom de la campagne.');
  mkdirSync(folder, { recursive: true });
  if (token) writeProfile(discordTokensPath(), { ...storedDiscordTokens(), [tokenEnv]: token });
  writeProfile(file, config);
  return { campaign, file };
}
