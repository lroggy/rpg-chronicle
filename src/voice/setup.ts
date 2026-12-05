import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { discordToken, discordTokensPath, genericProfilePath, storedDiscordTokens } from './config.js';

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

function saveLocal(path: string, value: object) {
  const temporary = resolve(dirname(path), randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}

export function saveCampaignSetup(input: Input) {
  const campaign = label(input?.campaign, 41);
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Utilise un identifiant de campagne comme ma-campagne.');
  const generic = campaign === 'generique';
  const bot = generic ? 'nilo' : input.discordBot;
  if (bot !== 'nilo' && bot !== 'campaign') throw new Error('Choisis le bot.');
  const folder = resolve('local', 'campaigns', campaign);
  const file = resolve(folder, 'voice.json');
  for (const dir of [resolve('local'), resolve('local', 'campaigns'), folder, file]) {
    if (existsSync(dir) && realpathSync(dir) !== dir) throw new Error('Configuration indirecte.');
  }
  if (!generic && existsSync(file)) throw new Error('Cette campagne existe déjà.');
  const defaults = generic ? JSON.parse(readFileSync(existsSync(file) ? file : genericProfilePath, 'utf8').replace(/^\uFEFF/, '')) : {};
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
    guildId: discordId(input.guildId), channelId: discordId(input.channelId), operatorId: discordId(input.operatorId),
    ...(niloApplicationId ? { niloApplicationId } : {}),
    ...(generic && defaults.bots !== undefined ? {} : { bots, defaultBot: bot }),
  };
  if (!config.displayName) throw new Error('Indique le nom de la campagne.');
  mkdirSync(folder, { recursive: true });
  if (token) saveLocal(discordTokensPath(), { ...storedDiscordTokens(), [tokenEnv]: token });
  saveLocal(file, config);
  return { campaign, file };
}
