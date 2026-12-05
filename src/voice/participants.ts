import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';

type Participant = { role: 'mj' } | { role: 'joueur'; characters: string[]; defaultCharacter?: string };

export function characterName(value: unknown): string {
  if (typeof value !== 'string' || value.length > 100 || /[\r\n\t]/.test(value)) {
    throw new Error('Nom de personnage invalide');
  }
  return value.trim();
}

export function campaignParticipants(campaign: string) {
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Campagne invalide');
  const path = resolve('local', 'campaigns', campaign, 'participants.json');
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
    if (!/^\d{17,20}$/.test(id) || !value || typeof value !== 'object' || !('role' in value)) {
      throw new Error('Entrée invalide dans participants.json');
    }
    if (value.role === 'mj') participants.set(id, { role: 'mj' });
    else if (value.role === 'joueur' && 'characters' in value && Array.isArray(value.characters)) {
      const characters = [...new Set(value.characters.map(characterName))];
      if (!characters.length || characters.includes('')) throw new Error('Personnage manquant dans participants.json');
      const defaultCharacter = 'defaultCharacter' in value ? characterName(value.defaultCharacter) : undefined;
      if (defaultCharacter !== undefined && !characters.includes(defaultCharacter)) {
        throw new Error('Personnage par défaut absent de la liste dans participants.json');
      }
      participants.set(id, { role: 'joueur', characters, defaultCharacter });
    } else throw new Error('Rôle invalide dans participants.json');
  }
  return participants;
}
