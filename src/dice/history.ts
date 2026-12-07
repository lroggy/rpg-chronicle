import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { RollResult } from './engine.js';

export const snowflake = /^\d{17,20}$/;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const campaignName = /^[a-z][a-z0-9-]{0,40}$/;
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

export type RollContext = { campaignId: string; sessionId: string | null; discordUserId: string;
  interactionId: string; timestamp: string };
export type DiceEvent = RollContext & RollResult & { system: 'knight' };

function campaignDirectory(campaign: string) {
  if (!campaignName.test(campaign)) throw new Error('Campagne de dés invalide.');
  return resolve('data', campaign);
}

function readLocal(file: string) {
  try {
    if (realpathSync(file) !== file) throw new Error('Fichier de dés indirect.');
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

function writeLocal(file: string, directory: string, value: unknown, replace: boolean) {
  mkdirSync(directory, { recursive: true });
  if (realpathSync(directory) !== directory) throw new Error('Dossier de dés indirect.');
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, JSON.stringify(value) + '\n', { flag: 'wx', flush: true });
    if (replace) renameSync(temp, file);
    else linkSync(temp, file);
  } finally { rmSync(temp, { force: true }); }
}

export function rememberRoll(context: RollContext, resolveRoll: () => RollResult) {
  if (!snowflake.test(context.interactionId) || !snowflake.test(context.discordUserId) ||
      (context.sessionId !== null && !uuid.test(context.sessionId))) throw new Error('Identifiants du jet invalides.');
  const root = campaignDirectory(context.campaignId);
  const archive = join(root, '.dice', 'rolls');
  let sessions: string[] = [];
  try {
    sessions = readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && uuid.test(entry.name)).map(entry => join(root, entry.name, 'dice'));
  } catch (error) {
    if (!missing(error)) throw error;
  }
  const directory = context.sessionId ? join(root, context.sessionId, 'dice') : archive;
  const name = context.interactionId + '.json';
  const previous = (dir: string) => {
    const text = readLocal(join(dir, name));
    if (text === undefined) return null;
    const event: DiceEvent = JSON.parse(text);
    if (event.discordUserId !== context.discordUserId || event.interactionId !== context.interactionId ||
        event.campaignId !== context.campaignId) throw new Error('Contexte du jet incohérent.');
    return { event, created: false };
  };
  for (const dir of new Set([directory, archive, ...sessions])) {
    const existing = previous(dir);
    if (existing) return existing;
  }
  const event: DiceEvent = { ...context, system: 'knight', ...resolveRoll() };
  try { writeLocal(join(directory, name), directory, event, false); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const existing = previous(directory);
    if (existing) return existing;
    throw error;
  }
  return { event, created: true };
}

export function panelState(campaign: string, applicationId: string, channelId: string) {
  if (![applicationId, channelId].every(id => snowflake.test(id))) throw new Error('Identifiants du panneau invalides.');
  const directory = join(campaignDirectory(campaign), '.dice');
  const file = join(directory, applicationId + '-' + channelId + '.json');
  return {
    read() {
      const text = readLocal(file);
      if (text === undefined) return null;
      const id: unknown = JSON.parse(text);
      if (typeof id !== 'string' || !snowflake.test(id)) throw new Error('Identifiant du panneau invalide.');
      return id;
    },
    save(id: string) { writeLocal(file, directory, id, true); },
  };
}
