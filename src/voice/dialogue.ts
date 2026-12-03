import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readJournal } from './journal.js';
import type { Segment } from './review.js';

function timestamp(ms: number) {
  const hours = Math.floor(ms / 3600000);
  return [hours, Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map(value => String(value).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
}

export function dialogueBlocks(segments: Segment[]) {
  const blocks: Segment[] = [];
  for (const segment of segments) {
    const current = blocks.at(-1);
    const gap = current ? segment.startMs - current.endMs : 0;
    if (current && current.speakerId === segment.speakerId && gap >= -100 && gap <= 850 &&
        !/[.!?…][»”"')\]]*\s*$/u.test(current.text) && segment.endMs - current.startMs <= 25000 &&
        current.text.length + segment.text.length <= 380) {
      current.text += ' ' + segment.text;
      current.endMs = Math.max(current.endMs, segment.endMs);
    } else blocks.push({ ...segment });
  }
  return blocks;
}

export function writeDialogue(directory: string) {
  const dir = resolve(directory);
  const load = (name: string) => {
    const path = join(dir, name);
    if (realpathSync(path) !== path) throw new Error('Fichier indirect');
    return readFileSync(path, 'utf8');
  };
  const names = new Map(readJournal(load('events.jsonl')).filter(e => e.type === 'locuteur').map(e => [e.id, e.nom]));
  const { segments }: { segments: Segment[] } = JSON.parse(load('transcript.json'));
  const lines = dialogueBlocks(segments).map(s => {
    const name = names.get(s.speakerId);
    const label = name ? `${name} (${s.speakerId})` : s.speakerId;
    return `[${timestamp(s.startMs)} – ${timestamp(s.endMs)}] ${label} : ${s.text}`;
  });
  const temp = join(dir, randomUUID() + '.tmp');
  writeFileSync(temp, (lines.join('\n') || 'Aucune parole détectée.') + '\n');
  renameSync(temp, join(dir, 'transcript.txt'));
  return lines.length;
}
