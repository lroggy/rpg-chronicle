import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { readJournal } from './journal.js';
import { campaignParticipants, characterName } from './participants.js';

export type Segment = { speakerId: string; startMs: number; endMs: number; text: string;
  qualityFlags?: string[]; rawSegmentIds?: string[]; spellingChanges?: { before: string; after: string }[] };
const correctionsFile = 'transcript-corrections.json';
const charactersFile = 'transcript-characters.json';
const annotationsFile = 'transcript-annotations.json';
const tags = ['hors-jeu', 'rp', 'action', 'mj', 'règles'] as const;
const dispositions = ['included', 'excluded', 'deleted'] as const;
type Tag = typeof tags[number];
type Disposition = typeof dispositions[number];
type Annotation = { tag?: Tag; disposition?: Disposition; checked?: boolean };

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
  const segments = input.segments as Segment[];
  return { directory, segments, speakers: (input.speakers ?? segments.map(s => s.speakerId)) as string[] };
}

export function generationSource(directory: string, speakers: string[]) {
  let settings;
  try { settings = JSON.parse(readFileSync(file(directory, 'chronicle-input.json'), 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    settings = {};
  }
  const omit: string[] = settings.excludeSpeakers ?? [];
  if (!Array.isArray(omit) || !omit.every(id => speakers.includes(id))) throw new Error('Locuteur exclu inconnu');
  return { omit, rehearsal: settings.sessionType === 'technical-test' };
}

export function includedInGeneration(segment: { speakerId: string; disposition: Disposition }, omit: string[]) {
  return segment.disposition === 'included' && !omit.includes(segment.speakerId);
}

function key(segment: Segment, index: number) {
  const { speakerId, startMs, endMs, text } = segment;
  return createHash('sha256').update(JSON.stringify([index, speakerId, startMs, endMs, text])).digest('hex');
}

function readEdits<T = string>(directory: string, name: string): Record<string, T> {
  try { return JSON.parse(readFileSync(file(directory, name), 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

function writeEdits<T>(directory: string, name: string, edits: Record<string, T>) {
  const temporary = join(directory, randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(edits, null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, join(directory, name));
  } finally { rmSync(temporary, { force: true }); }
}

function reviewMark(text: string, annotation: Annotation = {}, qualityFlags?: string[]) {
  const credit = /^\s*(?:sous[- ]titres (?:réalisés|créés|faits) par (?:la communauté d[’'])?amara\.org|transcription par amara\.org)[.!\s]*$/iu.test(text);
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const repetition = words.length >= 3 && words.every(word => word === words[0]);
  return {
    tag: annotation.tag ?? '',
    checked: annotation.checked === true,
    disposition: annotation.disposition ?? (credit ? 'excluded' : 'included'),
    flag: credit ? 'Crédit de sous-titres probable' :
      repetition || qualityFlags?.includes('repetition-loop') ? 'Répétition à vérifier' :
      qualityFlags?.length ? 'Décodage Whisper à vérifier à l’écoute' : '',
  };
}

export function reviewMarks(directory: string, original: Segment[], edited = original) {
  const annotations = readEdits<Annotation>(directory, annotationsFile);
  return original.map((segment, i) => reviewMark(edited[i].text, annotations[key(segment, i)],
    edited[i].text === segment.text ? segment.qualityFlags : undefined));
}

export function applyCorrections(directory: string, segments: Segment[]) {
  const corrections = readEdits(directory, correctionsFile);
  return segments.map((segment, index) => ({ ...segment, text: corrections[key(segment, index)] ?? segment.text }));
}

export function transcriptRevision(campaign: string, directory: string, original: Segment[]) {
  const segments = applyCorrections(directory, original);
  const marks = reviewMarks(directory, original, segments);
  const effective = marks.map(({ tag, disposition }) => [tag, disposition]);
  const changed = marks.some(mark => mark.tag || mark.disposition !== 'included');
  const participants = campaignParticipants(campaign);
  const named = readEdits(directory, charactersFile);
  const roles = original.map((segment, i) => {
    const profile = participants.get(segment.speakerId);
    const defaultCharacter = profile?.role === 'joueur'
      ? profile.defaultCharacter ?? (profile.characters.length === 1 ? profile.characters[0] : '') : '';
    return { role: profile?.role ?? '', character: named[key(segment, i)] || defaultCharacter };
  });
  const content = segments.map(segment => {
    const copy = { ...segment };
    delete copy.rawSegmentIds;
    delete copy.qualityFlags;
    delete copy.spellingChanges;
    return copy;
  });
  const revisionInput = roles.some(({ role, character }) => role || character) ? [content, effective, roles] :
    changed ? [content, effective] : content;
  return {
    segments, marks, roles,
    corrected: segments.filter((s, i) => original[i].text !== s.text).length,
    revision: createHash('sha256').update(JSON.stringify(revisionInput)).digest('hex'),
  };
}

export function segmentAttributions(campaign: string, directory: string, segments: Segment[]) {
  const names = new Map(readJournal(readFileSync(file(directory, 'events.jsonl'), 'utf8'))
    .filter(e => e.type === 'locuteur').map(e => [e.id, e.nom]));
  const participants = campaignParticipants(campaign);
  const characters = readEdits(directory, charactersFile);
  return segments.map((segment, index) => {
    const participant = participants.get(segment.speakerId);
    const charactersForPlayer = participant?.role === 'joueur' ? participant.characters : [];
    const character = characters[key(segment, index)] ?? '';
    const fallback = names.get(segment.speakerId) ?? segment.speakerId;
    const defaultSpeaker = participant?.role === 'mj' ? 'MJ' :
      participant?.defaultCharacter ?? (charactersForPlayer.join(' / ') || fallback);
    const speaker = character || defaultSpeaker;
    const exportSpeaker = participant || character || fallback === segment.speakerId
      ? speaker : `${fallback} (${segment.speakerId})`;
    const characterLabel = character || (participant?.role === 'mj' ? 'MJ' :
      participant?.defaultCharacter ?? (charactersForPlayer.length === 1 ? charactersForPlayer[0] : ''));
    return { character, defaultSpeaker, speaker, exportSpeaker, characterLabel, charactersForPlayer };
  });
}

export function review(campaign: string, id: string) {
  const { directory, segments } = transcriptSource(campaign, id);
  const attributions = segmentAttributions(campaign, directory, segments);
  const edited = applyCorrections(directory, segments);
  const marks = reviewMarks(directory, segments, edited);
  return edited.map((segment, index) => {
    const { character, defaultSpeaker, speaker, charactersForPlayer } = attributions[index];
    return { ...segment, index, key: key(segments[index], index), original: segments[index].text,
      character, defaultSpeaker, speaker, charactersForPlayer, ...marks[index] };
  });
}

export function saveAnnotations(campaign: string, id: string, input: {
  items: { index: number; key: string }[]; tag?: Tag | ''; disposition?: Disposition | ''; checked?: boolean;
}) {
  const { directory, segments } = transcriptSource(campaign, id);
  const { items, tag, disposition, checked } = input ?? {};
  if (!Array.isArray(items) || !items.length || items.length > 300 ||
      (tag !== undefined && tag !== '' && !tags.includes(tag)) ||
      (disposition !== undefined && disposition !== '' && !dispositions.includes(disposition)) ||
      (checked !== undefined && typeof checked !== 'boolean') ||
      (tag === undefined && disposition === undefined && checked === undefined)) throw new Error('Annotation invalide.');
  const edits = readEdits<Annotation>(directory, annotationsFile);
  for (const item of items) {
    const segment = item && Number.isInteger(item.index) ? segments[item.index] : undefined;
    if (!segment || key(segment, item.index) !== item.key) throw new Error('La transcription a changé. Recharge la page.');
    const current = edits[item.key] ?? {};
    const entry = { tag: tag === undefined ? current.tag : tag || undefined,
      disposition: disposition === undefined ? current.disposition : disposition || undefined,
      checked: checked === undefined ? current.checked : checked || undefined };
    if (entry.tag || entry.disposition || entry.checked) edits[item.key] = entry;
    else delete edits[item.key];
  }
  writeEdits(directory, annotationsFile, edits);
  return { ok: true };
}

export function saveCharacter(campaign: string, id: string, change: { index: number; key: string; previous: string; character: unknown }) {
  const { directory, segments } = transcriptSource(campaign, id);
  const segment = Number.isInteger(change.index) ? segments[change.index] : undefined;
  if (!segment || key(segment, change.index) !== change.key) throw new Error('La transcription a changé. Recharge la page.');
  const edits = readEdits(directory, charactersFile);
  if ((edits[change.key] ?? '') !== change.previous) throw new Error('L’attribution a déjà été modifiée. Recharge la page.');
  const character = characterName(change.character);
  if (character) edits[change.key] = character;
  else delete edits[change.key];
  writeEdits(directory, charactersFile, edits);
  return { character };
}

export function saveCorrection(campaign: string, id: string, change: { index: number; key: string; previous: string; text: string }) {
  const { directory, segments } = transcriptSource(campaign, id);
  const segment = Number.isInteger(change.index) ? segments[change.index] : undefined;
  if (!segment || key(segment, change.index) !== change.key) throw new Error('La transcription a changé. Recharge la page.');
  if (typeof change.text !== 'string' || !change.text.trim() || change.text.length > 4000) throw new Error('Réplique invalide');
  const corrections = readEdits(directory, correctionsFile);
  if ((corrections[change.key] ?? segment.text) !== change.previous) throw new Error('La réplique a déjà été modifiée. Recharge la page.');
  const text = change.text.trim();
  if (text === segment.text) delete corrections[change.key];
  else corrections[change.key] = text;
  writeEdits(directory, correctionsFile, corrections);
  return { text, ...reviewMark(text, readEdits<Annotation>(directory, annotationsFile)[change.key],
    text === segment.text ? segment.qualityFlags : undefined) };
}

export async function audioExcerpt(campaign: string, id: string, index: number, context = false) {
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
    const margin = context ? 2500 : 350;
    const start = Math.max(0, segment.startMs - margin);
    const end = Math.min(segment.endMs + margin, start + (context ? 125000 : 121000));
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

export async function proposeExcerpt(config: string, campaign: string, id: string, input: {
  index?: number; key?: string; hint?: string; fromMs?: number; toMs?: number;
}) {
  const { segments } = transcriptSource(campaign, id);
  const index = input?.index;
  const segment = typeof index === 'number' && Number.isInteger(index) ? segments[index] : undefined;
  if (!segment || index === undefined || key(segment, index) !== input.key) throw new Error('La réplique a changé. Recharge la page.');
  const { speakerId } = segment;
  const startMs = input.fromMs ?? segment.startMs;
  const endMs = input.toMs ?? segment.endMs;
  if (!/^\d{17,20}$/.test(speakerId) || !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) ||
      startMs < segment.startMs || endMs > segment.endMs || startMs < 0 ||
      endMs <= startMs || endMs - startMs > 60000) throw new Error('Choisis jusqu’à 60 secondes à l’intérieur de la réplique.');
  const hint = input.hint;
  if (typeof hint !== 'string' || hint.length > 120 || /\p{Cc}/u.test(hint)) throw new Error('Indice invalide.');
  const python = resolve('.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const args = ['transcription/transcribe.py', config, id, '--excerpt', speakerId, String(startMs), String(endMs)];
  if (hint.trim()) args.push('--hint=' + hint.trim());
  try {
    const { stdout } = await promisify(execFile)(python, args, {
      windowsHide: true, timeout: 120000, maxBuffer: 256000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    return JSON.parse(stdout) as { text: string; model: string };
  } catch {
    throw new Error('Retranscription indisponible. Vérifie la piste WAV, le modèle installé et la longueur de l’indice.');
  }
}
