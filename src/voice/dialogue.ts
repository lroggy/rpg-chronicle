import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { reviewMarks, segmentAttributions, type Segment } from './review.js';

function timestamp(ms: number) {
  const hours = Math.floor(ms / 3600000);
  return [hours, Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map(value => String(value).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
}

export function dialogueBlocks<T extends Segment & { speaker?: string }>(segments: T[]) {
  const blocks: T[] = [];
  for (const segment of segments) {
    const current = blocks.at(-1);
    const gap = current ? segment.startMs - current.endMs : 0;
    if (current && current.speakerId === segment.speakerId && current.speaker === segment.speaker && gap >= -100 && gap <= 850 &&
        (gap <= 350 || !/[.!?…][»”"')\]]*\s*$/u.test(current.text)) && segment.endMs - current.startMs <= 25000 &&
        current.text.length + segment.text.length <= 380) {
      current.text += ' ' + segment.text;
      current.endMs = Math.max(current.endMs, segment.endMs);
    } else blocks.push({ ...segment });
  }
  return blocks;
}

export function dialogueText(directory: string) {
  const dir = resolve(directory);
  const load = (name: string) => {
    const path = join(dir, name);
    if (realpathSync(path) !== path) throw new Error('Fichier indirect');
    return readFileSync(path, 'utf8');
  };
  const { segments }: { segments: Segment[] } = JSON.parse(load('transcript.json'));
  const attributions = segmentAttributions(basename(dirname(dir)), dir, segments);
  const marks = reviewMarks(dir, segments);
  const blocks = dialogueBlocks(segments.flatMap((segment, index) => marks[index].disposition === 'deleted'
    ? [] : [{ ...segment, speaker: attributions[index].exportSpeaker }]));
  const lines = blocks.map(s => `[${timestamp(s.startMs)} – ${timestamp(s.endMs)}] ${s.speaker} : ${s.text}`);
  return { text: (lines.join('\n') || 'Aucune parole détectée.') + '\n', count: lines.length };
}

export function writeDialogue(directory: string) {
  const dir = resolve(directory);
  const { text, count } = dialogueText(dir);
  const temp = join(dir, randomUUID() + '.tmp');
  writeFileSync(temp, text);
  renameSync(temp, join(dir, 'transcript.txt'));
  return count;
}
