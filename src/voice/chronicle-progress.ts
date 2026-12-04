import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Evidence { kind: string; fact: string; sources: number[] }
export interface GenerationCheckpoint {
  generationId: string;
  fingerprint: string;
  transcriptRevision: string;
  batchCount: number;
  completedBatches: number;
  facts: Evidence[];
  completedPassages: number;
  sections: string[];
}

const name = 'chronicle-progress.json';

export function loadCheckpoint(directory: string): GenerationCheckpoint | undefined {
  const file = join(directory, name);
  try {
    if (realpathSync(file) !== file) throw new Error('Fichier de reprise indirect');
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
}

export function saveCheckpoint(directory: string, checkpoint: GenerationCheckpoint) {
  const temp = join(directory, randomUUID() + '.tmp');
  try {
    writeFileSync(temp, JSON.stringify(checkpoint) + '\n', { flag: 'wx', flush: true });
    renameSync(temp, join(directory, name));
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

export function clearCheckpoint(directory: string) {
  rmSync(join(directory, name), { force: true });
}
