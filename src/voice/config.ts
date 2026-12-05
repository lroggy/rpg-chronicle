import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const genericProfilePath = fileURLToPath(new URL('../../profiles/generique/voice.json', import.meta.url));

export const botChoices = {
  campaign: 'Bot de la campagne',
  nilo: 'Nilo',
} as const;
export type BotChoice = keyof typeof botChoices;

export const localGenericProfilePath = () => resolve('local', 'campaigns', 'generique', 'voice.json');

export function readVoiceConfig(path: string, choice?: BotChoice) {
  const config = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  const hasOwnBot = config.campaign !== 'generique' && !!config.applicationId && !!config.tokenEnv;
  const choices: BotChoice[] = hasOwnBot ? ['campaign', 'nilo'] : ['nilo'];
  const selected: BotChoice = choice ?? (hasOwnBot && config.discordBot !== 'nilo' ? 'campaign' : 'nilo');
  if (!choices.includes(selected)) throw new Error('Ce bot est indisponible pour la campagne.');
  if (selected === 'campaign') return { ...config, selectedBot: selected, choices };
  const { applicationId, tokenEnv, botName } = JSON.parse(readFileSync(genericProfilePath, 'utf8'));
  if (resolve(path) === genericProfilePath) return { ...config, applicationId, tokenEnv, botName, selectedBot: selected, choices };
  const local = localGenericProfilePath();
  let override: unknown;
  try {
    if (realpathSync(local) !== local) throw new Error('Profil Nilo indirect.');
    override = JSON.parse(readFileSync(local, 'utf8').replace(/^\uFEFF/, '')).niloApplicationId;
    if (override !== undefined && (typeof override !== 'string' || !/^\d{17,20}$/.test(override))) {
      throw new Error('Identifiant local de Nilo invalide.');
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return { ...config, applicationId: override ?? applicationId, tokenEnv, botName, selectedBot: selected, choices };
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
