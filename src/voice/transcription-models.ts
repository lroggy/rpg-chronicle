import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { campaignDirectory, campaignFileName, directPath, existingCampaignProfile, jsonProfile, writeProfile } from '../campaign/profile.js';
import { genericProfilePath } from './config.js';

export const defaultWhisperModel = 'faster-whisper-medium';

export function installedWhisperModels() {
  const root = resolve('models');
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^[a-z0-9_-]+$/i.test(entry.name) &&
      ['tokenizer.json', 'model.bin'].every(file =>
        statSync(join(root, entry.name, file), { throwIfNoEntry: false })?.isFile()))
    .map(entry => entry.name).sort();
}

export function saveWhisperModel(path: string, campaign: string, model: string) {
  if (!installedWhisperModels().includes(model)) throw new Error('Ce modèle Whisper n’est pas installé.');
  const folder = campaignDirectory(campaign);
  for (const dir of [resolve('local'), resolve('local/campaigns'), folder]) {
    if (existsSync(dir)) directPath(dir);
  }
  const previous = existingCampaignProfile(folder);
  if ((previous ?? genericProfilePath) !== path) throw new Error('Le profil de campagne a changé.');
  const config = jsonProfile(path);
  if (config.campaign !== campaign) throw new Error('Le profil de campagne a changé.');
  const file = previous ?? join(folder, campaignFileName);
  mkdirSync(folder, { recursive: true });
  writeProfile(file, { ...config, transcription: { ...config.transcription, model } });
  return file;
}
