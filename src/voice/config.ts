import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { campaignChannels, campaignDirectory, campaignFileName, readCampaignProfile, resolveCampaignProfile } from '../campaign/profile.js';

export const genericProfilePath = fileURLToPath(new URL('../../profiles/generique/campaign.json', import.meta.url));

export const localGenericProfilePath = () => resolve(campaignDirectory('generique'), campaignFileName);

type ChronicleOptions = { model?: string; port?: number; voiceFile?: string };

export function chronicleOptions(overrides?: ChronicleOptions) {
  const defaults = readCampaignProfile(genericProfilePath).chronicle as ChronicleOptions;
  return { ...defaults, ...overrides, port: overrides?.port ?? defaults.port ?? 11434 };
}

type DiscordBot = { name: string } & (
  { profile: 'nilo' } | { applicationId: string; tokenEnv: string }
);

interface VoiceProfile {
  campaign: string;
  enabled?: boolean;
  displayName?: string;
  applicationId?: string;
  tokenEnv?: string;
  botName?: string;
  discordBot?: string;
  defaultBot?: string;
  bots?: unknown;
  guildId: string;
  channelId?: string;
  channelIds?: string[];
  channels?: { voice?: string[]; text?: Record<string, string> };
  operatorId: string;
  playbackTest?: boolean;
  excludedParticipantIds?: string[];
  consentMode?: 'discord' | 'oral';
  voiceActivityThresholdDb?: number;
  notion?: unknown;
  chronicle?: ChronicleOptions;
  transcription?: { model?: string; device?: string };
  dice?: unknown;
}

function namedBots(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Liste de bots invalide.');
  const bots = new Map<string, DiscordBot>();
  for (const [id, entry] of Object.entries(value)) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(id) || !entry || typeof entry !== 'object' ||
        typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 80 || /\p{Cc}/u.test(entry.name)) {
      throw new Error('Identifiant ou nom de bot invalide.');
    }
    if (entry.profile === 'nilo') bots.set(id, { name: entry.name.trim(), profile: 'nilo' });
    else {
      if (entry.profile !== undefined || typeof entry.applicationId !== 'string' || !/^\d{17,20}$/.test(entry.applicationId) ||
          typeof entry.tokenEnv !== 'string' || !/^RPG_DISCORD_TOKEN_[A-Z0-9_]+$/.test(entry.tokenEnv)) {
        throw new Error('Configuration Discord invalide pour le bot ' + id + '.');
      }
      bots.set(id, { name: entry.name.trim(), applicationId: entry.applicationId, tokenEnv: entry.tokenEnv });
    }
  }
  if (!bots.size) throw new Error('Configure au moins un bot pour cette campagne.');
  return bots;
}

function niloIdentity(path: string) {
  const { applicationId, tokenEnv } = readCampaignProfile(genericProfilePath) as {
    applicationId: string; tokenEnv: string;
  };
  if (resolveCampaignProfile(path) === genericProfilePath) return { applicationId, tokenEnv };
  const local = localGenericProfilePath();
  let override: string | undefined;
  try {
    const candidate: unknown = readCampaignProfile(local).niloApplicationId;
    if (candidate !== undefined && (typeof candidate !== 'string' || !/^\d{17,20}$/.test(candidate))) {
      throw new Error('Identifiant local de Nilo invalide.');
    }
    override = candidate;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return { applicationId: override ?? applicationId, tokenEnv };
}

export function readVoiceConfig(path: string, choice?: string) {
  const config: VoiceProfile = readCampaignProfile(path);
  const channels = campaignChannels(config);
  const bots = config.bots === undefined ? new Map<string, DiscordBot>() : namedBots(config.bots);
  if (config.bots === undefined) {
    if (config.campaign !== 'generique' && config.applicationId && config.tokenEnv) {
      bots.set('campaign', {
        name: config.botName?.trim() || 'Bot de la campagne', applicationId: config.applicationId, tokenEnv: config.tokenEnv,
      });
    }
    bots.set('nilo', { name: 'Nilo', profile: 'nilo' });
  }
  const defaultBot = config.bots === undefined
    ? (bots.has('campaign') && config.discordBot !== 'nilo' ? 'campaign' : 'nilo')
    : (config.defaultBot ?? bots.keys().next().value);
  if (typeof defaultBot !== 'string' || !bots.has(defaultBot)) throw new Error('Bot par défaut indisponible.');
  const selectedBot = choice ?? defaultBot;
  const bot = bots.get(selectedBot);
  if (!bot) throw new Error('Ce bot est indisponible pour la campagne.');
  const sharedBot = 'profile' in bot;
  const { applicationId, tokenEnv } = sharedBot ? niloIdentity(path) : bot;
  const choices = [...bots].map(([id, entry]) => ({ id, label: entry.name }));
  return { ...config, channels, channelId: channels.voice[0] ?? '', channelIds: channels.voice.slice(1),
    applicationId, tokenEnv, botName: bot.name, sharedBot, selectedBot, choices };
}

export const discordTokensPath = () => resolve('local', 'discord-tokens.json');

export function storedDiscordTokens(): Record<string, string> {
  const file = discordTokensPath();
  try {
    if (realpathSync(file) !== file) throw new Error('Magasin de jetons indirect.');
    return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

export function discordToken(name: string) {
  if (!/^RPG_DISCORD_TOKEN_[A-Z0-9_]+$/.test(name)) return undefined;
  return storedDiscordTokens()[name] ?? process.env[name];
}
