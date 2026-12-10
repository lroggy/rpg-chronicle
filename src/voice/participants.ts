import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { campaignDirectory, campaignFileName, canonicalCampaign, directPath, existingCampaignProfile, jsonProfile,
  localCampaignRoot, missingFile, writeProfile } from '../campaign/profile.js';

export type Participant = { role: 'mj' } | { role: 'joueur'; characters: string[]; defaultCharacter?: string };

export function characterName(value: unknown): string {
  if (typeof value !== 'string' || value.length > 100 || /[\r\n\t]/.test(value)) {
    throw new Error('Nom de personnage invalide');
  }
  return value.trim();
}

function participantEntry(value: unknown): Participant {
  if (!value || typeof value !== 'object' || !('role' in value)) throw new Error('Participant invalide.');
  if (value.role === 'mj') return { role: 'mj' };
  if (value.role !== 'joueur' || !('characters' in value) || !Array.isArray(value.characters) ||
      value.characters.length > 30) throw new Error('Personnages du joueur invalides.');
  const characters = [...new Set(value.characters.map(characterName))];
  if (!characters.length || characters.includes('')) throw new Error('Personnage manquant.');
  const defaultCharacter = 'defaultCharacter' in value ? characterName(value.defaultCharacter) : undefined;
  if (defaultCharacter !== undefined && !characters.includes(defaultCharacter)) {
    throw new Error('Choisis un personnage par défaut parmi les noms renseignés.');
  }
  return { role: 'joueur', characters, defaultCharacter };
}

export function campaignParticipants(campaign: string) {
  const folder = campaignDirectory(campaign);
  const path = existingCampaignProfile(folder);
  const profile = path ? jsonProfile(path) : undefined;
  return readParticipants(folder, profile?.participants);
}

function readParticipants(folder: string, configured: unknown) {
  const participants = new Map<string, Participant>();
  let input = configured;
  if (input === undefined) {
    try { input = jsonProfile(resolve(folder, 'participants.json')); }
    catch (error) {
      if (missingFile(error)) return participants;
      throw error;
    }
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Participants invalides');
  for (const [id, value] of Object.entries(input)) {
    if (!/^\d{17,20}$/.test(id)) throw new Error('Identifiant de participant invalide.');
    participants.set(id, participantEntry(value));
  }
  return participants;
}

export function saveParticipant(campaign: string, id: string, value: unknown) {
  if (!/^\d{17,20}$/.test(id)) throw new Error('Identifiant de participant invalide.');
  const folder = campaignDirectory(campaign);
  for (const dir of [resolve('local'), localCampaignRoot(), folder]) {
    if (existsSync(dir)) directPath(dir);
  }
  const existing = existingCampaignProfile(folder);
  const before = existing && readFileSync(existing, 'utf8');
  const config = before === undefined ? undefined : JSON.parse(before.replace(/^\uFEFF/, ''));
  if (config && config.campaign !== campaign) throw new Error('Le profil de campagne a changé.');
  const participants = readParticipants(folder, config?.participants);
  if (value === null) participants.delete(id);
  else participants.set(id, participantEntry(value));
  mkdirSync(folder, { recursive: true });
  const updated = Object.fromEntries(participants);
  if (existing && config) {
    writeProfile(resolve(folder, campaignFileName), { ...canonicalCampaign(config), participants: updated }, () => {
      if (existingCampaignProfile(folder) !== existing || readFileSync(existing, 'utf8') !== before) {
        throw new Error('Le profil de campagne a changé.');
      }
    });
  } else writeProfile(resolve(folder, 'participants.json'), updated);
}
