import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export const campaignFileName = 'campaign.json';
export const legacyCampaignNames = ['voice.json', 'voices.json'];
export const localCampaignRoot = () => resolve('local', 'campaigns');
export const missingFile = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

export function campaignDirectory(campaign: string) {
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Campagne invalide.');
  return join(localCampaignRoot(), campaign);
}

export function directPath(path: string) {
  const file = resolve(path);
  if (realpathSync(file) !== file) throw new Error('Configuration de campagne indirecte.');
  return file;
}

export function existingCampaignProfile(directory: string) {
  for (const name of [campaignFileName, ...legacyCampaignNames]) {
    const file = resolve(directory, name);
    let stat;
    try { stat = lstatSync(file); }
    catch (error) { if (missingFile(error)) continue; throw error; }
    if (!stat.isFile()) throw new Error('Profil de campagne indirect ou invalide.');
    return directPath(file);
  }
}

export function resolveCampaignProfile(path: string) {
  const file = resolve(path);
  const name = basename(file).toLowerCase();
  return name === campaignFileName || legacyCampaignNames.includes(name)
    ? existingCampaignProfile(dirname(file)) ?? file : file;
}

export function jsonProfile(path: string) {
  return JSON.parse(readFileSync(directPath(path), 'utf8').replace(/^\uFEFF/, ''));
}

export function readCampaignProfile(path: string) {
  return jsonProfile(resolveCampaignProfile(path));
}

type ChannelSettings = {
  channelId?: string; channelIds?: string[];
  channels?: { voice?: string[]; text?: Record<string, string> }; dice?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function campaignChannels(profile: ChannelSettings) {
  const channels = profile.channels;
  const voice = channels?.voice ?? [profile.channelId, ...(profile.channelIds ?? [])].filter(Boolean) as string[];
  const text = channels?.text ?? {};
  if ((channels !== undefined && !isRecord(channels)) || !Array.isArray(voice) ||
      !voice.every(id => typeof id === 'string' && id.length) || !isRecord(text) ||
      !Object.values(text).every(id => typeof id === 'string' && id.length)) {
    throw new Error('Listes de salons de campagne invalides.');
  }
  const legacyDiceChannel = isRecord(profile.dice) ? profile.dice.channelId : undefined;
  return { ...channels, voice: [...new Set(voice)],
    text: { ...(typeof legacyDiceChannel === 'string' && legacyDiceChannel ? { dice: legacyDiceChannel } : {}), ...text } };
}

export function canonicalCampaign<T extends ChannelSettings>(profile: T) {
  const copy = { ...profile, channels: campaignChannels(profile) };
  delete copy.channelId;
  delete copy.channelIds;
  if (isRecord(copy.dice)) {
    copy.dice = { ...copy.dice };
    delete (copy.dice as Record<string, unknown>).channelId;
  }
  return copy;
}

export function writeProfile(path: string, value: object, check?: () => void) {
  const directory = directPath(dirname(resolve(path)));
  const file = join(directory, basename(path));
  const temporary = join(directory, randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    check?.();
    renameSync(temporary, file);
  } finally { rmSync(temporary, { force: true }); }
}
