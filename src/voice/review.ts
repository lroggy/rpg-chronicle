import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readJournal } from './journal.js';

export type Segment = { speakerId: string; startMs: number; endMs: number; text: string };
const correctionsFile = 'transcript-corrections.json';

function file(directory: string, name: string) {
  const path = join(directory, name);
  if (realpathSync(path) !== path) throw new Error('Fichier indirect');
  return path;
}

export function transcriptSource(campaign: string, id: string) {
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
    throw new Error('Campagne ou session invalide');
  }
  const directory = resolve('data', campaign, id);
  const input = JSON.parse(readFileSync(file(directory, 'transcript.json'), 'utf8'));
  if (input.campaign !== campaign || input.sessionId !== id) throw new Error('Origine du transcript incohérente');
  return { directory, segments: input.segments as Segment[] };
}

function key(segment: Segment, index: number) {
  const { speakerId, startMs, endMs, text } = segment;
  return createHash('sha256').update(JSON.stringify([index, speakerId, startMs, endMs, text])).digest('hex');
}

function readCorrections(directory: string): Record<string, string> {
  try { return JSON.parse(readFileSync(file(directory, correctionsFile), 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

export function applyCorrections(directory: string, segments: Segment[]) {
  const corrections = readCorrections(directory);
  return segments.map((segment, index) => ({ ...segment, text: corrections[key(segment, index)] ?? segment.text }));
}

export function transcriptRevision(directory: string, original: Segment[]) {
  const segments = applyCorrections(directory, original);
  return {
    segments,
    corrected: segments.filter((s, i) => original[i].text !== s.text).length,
    revision: createHash('sha256').update(JSON.stringify(segments)).digest('hex'),
  };
}

export function review(campaign: string, id: string) {
  const { directory, segments } = transcriptSource(campaign, id);
  const names = new Map(readJournal(readFileSync(file(directory, 'events.jsonl'), 'utf8'))
    .filter(e => e.type === 'locuteur').map(e => [e.id, e.nom]));
  return applyCorrections(directory, segments).map((segment, index) => ({
    ...segment, index, key: key(segments[index], index), original: segments[index].text,
    speaker: names.get(segment.speakerId) ?? segment.speakerId,
  }));
}

export function saveCorrection(campaign: string, id: string, change: { index: number; key: string; previous: string; text: string }) {
  const { directory, segments } = transcriptSource(campaign, id);
  const segment = Number.isInteger(change.index) ? segments[change.index] : undefined;
  if (!segment || key(segment, change.index) !== change.key) throw new Error('La transcription a changé. Recharge la page.');
  if (typeof change.text !== 'string' || !change.text.trim() || change.text.length > 4000) throw new Error('Réplique invalide');
  const corrections = readCorrections(directory);
  if ((corrections[change.key] ?? segment.text) !== change.previous) throw new Error('La réplique a déjà été modifiée. Recharge la page.');
  const text = change.text.trim();
  if (text === segment.text) delete corrections[change.key];
  else corrections[change.key] = text;
  const temporary = join(directory, randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(corrections, null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, join(directory, correctionsFile));
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return { text };
}

export async function audioExcerpt(campaign: string, id: string, index: number) {
  const { directory, segments } = transcriptSource(campaign, id);
  const segment = Number.isInteger(index) && index >= 0 ? segments[index] : undefined;
  if (!segment || !/^\d{17,20}$/.test(segment.speakerId) ||
      !Number.isSafeInteger(segment.startMs) || !Number.isSafeInteger(segment.endMs) ||
      segment.startMs < 0 || segment.endMs < segment.startMs) throw new Error('Réplique invalide');
  const track = await open(file(directory, segment.speakerId + '.wav'), 'r');
  try {
    const header = Buffer.alloc(44);
    const { bytesRead } = await track.read(header, 0, 44, 0);
    if (bytesRead !== 44 || header.toString('ascii', 0, 4) !== 'RIFF' ||
        header.toString('ascii', 8, 16) !== 'WAVEfmt ' || header.readUInt32LE(16) !== 16 ||
        header.readUInt16LE(20) !== 1 || header.readUInt16LE(22) !== 1 || header.readUInt32LE(24) !== 48000 ||
        header.readUInt16LE(34) !== 16 || header.toString('ascii', 36, 40) !== 'data') {
      throw new Error('Format de piste inattendu');
    }
    const start = Math.max(0, segment.startMs - 350);
    const end = Math.min(segment.endMs + 350, start + 40000);
    const length = Math.min(Math.floor((await track.stat()).size - 44), header.readUInt32LE(40), end * 96) - start * 96;
    if (length <= 0) throw new Error('Aucun audio à cet horodatage');
    const pcm = Buffer.alloc(length - length % 2);
    const result = await track.read(pcm, 0, pcm.length, 44 + start * 96);
    if (result.bytesRead !== pcm.length) throw new Error('Piste incomplète');
    header.writeUInt32LE(pcm.length + 36, 4);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
  } finally { await track.close(); }
}
