import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type Participant = { role: 'mj' } | { role: 'joueur'; characters: string[]; defaultCharacter?: string };

export function characterName(value: unknown): string {
  if (typeof value !== 'string' || value.length > 100 || /[\r\n\t]/.test(value)) {
    throw new Error('Nom de personnage invalide');
  }
  return value.trim();
}

function participantsPath(campaign: string) {
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Campagne invalide');
  return resolve('local', 'campaigns', campaign, 'participants.json');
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
  const path = participantsPath(campaign);
  const participants = new Map<string, Participant>();
  let content: string;
  try {
    if (realpathSync(path) !== path) throw new Error('Configuration des participants indirecte');
    content = readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return participants;
    throw error;
  }
  const input = JSON.parse(content.replace(/^\uFEFF/, ''));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Participants invalides');
  for (const [id, value] of Object.entries(input)) {
    if (!/^\d{17,20}$/.test(id)) throw new Error('Identifiant de participant invalide.');
    participants.set(id, participantEntry(value));
  }
  return participants;
}

export function saveParticipant(campaign: string, id: string, value: unknown) {
  if (!/^\d{17,20}$/.test(id)) throw new Error('Identifiant de participant invalide.');
  const path = participantsPath(campaign);
  const folder = dirname(path);
  for (const dir of [resolve('local'), resolve('local', 'campaigns'), folder]) {
    if (existsSync(dir) && realpathSync(dir) !== dir) throw new Error('Dossier des participants indirect.');
  }
  const participants = campaignParticipants(campaign);
  if (value === null) participants.delete(id);
  else participants.set(id, participantEntry(value));
  mkdirSync(folder, { recursive: true });
  const temporary = resolve(folder, randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(Object.fromEntries(participants), null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}
