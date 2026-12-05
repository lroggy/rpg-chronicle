import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { review, reviewMarks, segmentAttributions, type Segment } from './review.js';

function timestamp(ms: number) {
  const hours = Math.floor(ms / 3600000);
  return [hours, Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map(value => String(value).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
}

const sentenceEnd = /[.!?…][»”"')\]]*\s*$/u;

export function dialogueGroups<T extends Segment & { speaker?: string; hidden?: boolean }>(segments: T[]) {
  const groups: { block: T; parts: T[] }[] = [];
  let group: (typeof groups)[number] | undefined;
  for (const segment of segments) {
    const current = group?.block;
    if (segment.hidden) {
      if (current && (current.speakerId !== segment.speakerId || current.speaker !== segment.speaker)) group = undefined;
      continue;
    }
    const gap = current ? segment.startMs - current.endMs : 0;
    if (group && current && current.speakerId === segment.speakerId && current.speaker === segment.speaker && gap >= -250 &&
        (sentenceEnd.test(current.text)
          ? gap <= 1500 && Math.max(current.endMs, segment.endMs) - current.startMs <= 60000 &&
            current.text.length + 1 + segment.text.length <= 900
          : gap <= 3200)) {
      current.text += ' ' + segment.text;
      current.endMs = Math.max(current.endMs, segment.endMs);
      group.parts.push(segment);
    } else {
      group = { block: { ...segment }, parts: [segment] };
      groups.push(group);
    }
  }
  return groups;
}

export function dialogueBlocks<T extends Segment & { speaker?: string; hidden?: boolean }>(segments: T[]) {
  return dialogueGroups(segments).map(group => group.block);
}

export function reviewDialogue(campaign: string, id: string) {
  const items = review(campaign, id);
  const blockIds = new Map<number, number>();
  const groups = dialogueGroups(items.map(item => ({
    ...item, text: item.original, hidden: item.disposition === 'deleted',
  })));
  for (const { block, parts } of groups) {
    for (const part of parts) blockIds.set(part.index, block.index);
  }
  return items.map(item => ({ ...item, blockId: blockIds.get(item.index) ?? item.index }));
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
  const blocks = dialogueBlocks(segments.map((segment, index) => ({
    ...segment, speaker: attributions[index].exportSpeaker, hidden: marks[index].disposition === 'deleted',
  })));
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
