import { createReadStream, lstatSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { captureState, isClosure, readJournal, sessionMarkers } from './journal.js';
import { dialogueText } from './dialogue.js';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const speaker = /^\d{17,20}$/;
function root(campaign: string) {
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Campagne invalide');
  return resolve('data', campaign);
}

export async function sessionList(campaign: string) {
  const dir = root(campaign);
  const items = await readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const result = await Promise.all(items.filter(e => e.isDirectory() && uuid.test(e.name)).map(async e => {
    const journal = await safeFile(campaign, e.name, 'events.jsonl').catch(() => undefined);
    if (!journal) return undefined;
    const info = await stat(journal).catch(() => undefined);
    if (!info) return undefined;
    const events = await readFile(journal, 'utf8').then(readJournal).catch(() => []);
    const end = events.find(isClosure)?.ms;
    const last = end ?? events.at(-1)?.ms;
    const durationMs = typeof last === 'number' && Number.isFinite(last) && last >= 0 ? last : null;
    return { id: e.name, date: info.birthtime.toISOString(),
      durationMs, durationEstimated: end === undefined && durationMs !== null };
  }));
  return result.filter(e => e !== undefined).sort((a,b) => b.date.localeCompare(a.date));
}

async function safeFile(campaign: string, id: string, name: string) {
  if (!uuid.test(id)) throw new Error('Session invalide');
  const file = join(root(campaign), id, name);
  if (await realpath(file) !== file) throw new Error('Fichier indirect');
  return file;
}

export function deleteSession(campaign: string, id: string) {
  if (!uuid.test(id)) throw new Error('Session invalide');
  const directory = join(root(campaign), id);
  const journal = join(directory, 'events.jsonl');
  if (realpathSync(directory) !== directory || !lstatSync(directory).isDirectory() ||
      realpathSync(journal) !== journal || !lstatSync(journal).isFile()) {
    throw new Error('Dossier de session indirect');
  }
  if (captureState(readJournal(readFileSync(journal, 'utf8'))) === 'open') {
    throw new Error('Termine la capture avant de supprimer la session.');
  }
  rmSync(directory, { recursive: true, maxRetries: 1 });
}

export async function transcript(campaign: string, id: string) {
  const current = await safeFile(campaign, id, 'transcript.txt');
  try { return dialogueText(dirname(current)).text; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return readFile(current, 'utf8');
  }
}

export async function readSessionMarkers(campaign: string, id: string) {
  const journal = await safeFile(campaign, id, 'events.jsonl');
  return sessionMarkers(readJournal(await readFile(journal, 'utf8')));
}

async function packetTimes(file: string) {
  let tail: Buffer = Buffer.alloc(0);
  let first: number | null = null, last: number | null = null;
  for await (const chunk of createReadStream(file)) {
    const data: Buffer = tail.length ? Buffer.concat([tail, chunk]) : chunk;
    let offset = 0;
    while (offset + 6 <= data.length) {
      const next = offset + 6 + data.readUInt16LE(offset + 4);
      if (next > data.length) break;
      last = data.readUInt32LE(offset);
      first ??= last;
      offset = next;
    }
    tail = data.subarray(offset);
  }
  return { first, last, truncated: tail.length > 0 };
}

export async function sessionSummary(campaign: string, id: string) {
  const journal = await safeFile(campaign, id, 'events.jsonl');
  const events = readJournal(await readFile(journal, 'utf8'));
  const status = captureState(events);
  if (status === 'open') throw new Error('La prise est encore ouverte dans un processus actif.');
  if (status === 'unknown') throw new Error('Session ancienne sans clôture. Son état ne peut pas être vérifié.');
  const names = new Map<string,string>(), members = new Set<string>(), excluded = new Set<string>();
  const pauses: { ms: number; reason: string }[] = [];
  let started: number | null = null, recorded = 0, end: number | null = null, date = '';
  for (const e of events) {
    if (end !== null) break;
    if (e.type === 'session') date = e.utc ?? '';
    if (e.type === 'locuteur' && e.id && e.nom) names.set(e.id,e.nom);
    if (e.type === 'participants') for (const member of e.ids ?? []) members.add(member);
    if (e.type === 'sélection-piste' && e.id) {
      if (e.incluse) excluded.delete(e.id); else excluded.add(e.id);
    }
    if (e.type === 'enregistrement') started = e.ms;
    if (e.type === 'pause') {
      const closing = isClosure(e);
      const reason = e.reason ?? 'Pause';
      if (!closing && (started !== null || /interrompue|indisponible|quitté/i.test(reason))) pauses.push({ms:e.ms,reason});
      if (started !== null) recorded += e.ms - started;
      started = null;
      if (closing) end = e.ms;
    }
  }
  const files = await readdir(join(root(campaign),id));
  const transcription = files.includes('transcript.json') ? await (async () => {
    try {
      const file = await safeFile(campaign, id, 'transcript.json');
      const { model, device } = JSON.parse(await readFile(file, 'utf8'));
      return typeof model === 'string' && model && (device === 'cpu' || device === 'cuda') ? { model, device } : undefined;
    } catch { return undefined; }
  })() : undefined;
  for (const name of files) if (/^\d{17,20}\.packets$/.test(name)) members.add(name.split('.')[0]);
  const tracks = [];
  for (const person of members) {
    if (!speaker.test(person)) continue;
    const name = person + '.packets';
    const times = files.includes(name) ? await packetTimes(await safeFile(campaign,id,name)) : { first:null,last:null,truncated:false };
    tracks.push({ name:names.get(person) ?? person, excluded:excluded.has(person), ...times });
  }
  const lastPacket = tracks.reduce<number | null>((last, track) =>
    track.last === null ? last : Math.max(last ?? 0, track.last), null);
  if (end === null) {
    end = Math.max(events.at(-1)?.ms ?? 0, lastPacket ?? 0);
    if (started !== null && lastPacket !== null) recorded += Math.max(0, lastPacket - started);
  }
  return { id,date,end,recorded,pauses,tracks,status,lastPacket,transcription,markers:sessionMarkers(events),
    hasAudio:tracks.some(t=>t.first!==null),hasTranscript:files.includes('transcript.txt') };
}
