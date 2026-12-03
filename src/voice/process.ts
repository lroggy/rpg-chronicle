import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureState, readJournal } from './journal.js';
import { exportSession } from './export.js';

function run(program: string, args: string[], progress?: (stage: string) => void) {
  return new Promise<void>((ok, fail) => {
    const child = spawn(program, args, { stdio: progress ? ['inherit','inherit','inherit','ipc'] : 'inherit', windowsHide: true });
    if (progress) child.on('message', stage => { if (typeof stage === 'string') progress(stage); });
    child.once('error', fail);
    child.once('exit', code => code === 0 ? ok() : fail(new Error(`Traitement interrompu (code ${code})`)));
  });
}

// Keep Discord heartbeats and interactions responsive during Opus decoding.
export function processInBackground(config: string, session: string, progress?: (stage: string) => void, recover = false) {
  const cli = fileURLToPath(new URL('./cli.js', import.meta.url));
  return run(process.execPath, [cli, recover ? 'recover' : 'process', config, session], progress);
}

function timestamp(ms: number) {
  const hours = Math.floor(ms / 3600000);
  return [hours, Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map(value => String(value).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
}

export async function processSession(config: string, id: string, recover = false) {
  const { campaign } = JSON.parse(readFileSync(config, 'utf8'));
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw new Error('Campagne ou session invalide');
  const dir = resolve(realpathSync('data'), campaign, id);
  if (realpathSync(dir) !== dir) throw new Error('Dossier de session indirect');
  const journal = join(dir, 'events.jsonl');
  if (realpathSync(journal) !== journal) throw new Error('Journal indirect');
  const events = readJournal(readFileSync(journal, 'utf8'));
  const state = captureState(events);
  if (state !== 'closed' && !(recover && state === 'interrupted')) {
    throw new Error('Clôturer la capture avant le traitement. La récupération exige un arrêt confirmé.');
  }
  if (!readdirSync(dir).some(name => /^\d{17,20}\.packets$/.test(name))) return false;
  exportSession(dir);
  process.send?.('Transcription française en cours');
  const python = resolve('.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  await run(python, ['transcription/transcribe.py', config, id]);
  process.send?.('Écriture du dialogue');
  const names = new Map(events.filter(e => e.type === 'locuteur').map(e => [e.id, e.nom]));
  const { segments }: { segments: { startMs: number; endMs: number; speakerId: string; text: string }[] } =
    JSON.parse(readFileSync(join(dir, 'transcript.json'), 'utf8'));
  const lines = segments.map(s => {
    const name = names.get(s.speakerId);
    const label = name ? `${name} (${s.speakerId})` : s.speakerId;
    return `[${timestamp(s.startMs)} – ${timestamp(s.endMs)}] ${label} : ${s.text}`;
  });
  const temporary = join(dir, randomUUID() + '.tmp');
  writeFileSync(temporary, (lines.join('\n') || 'Aucune parole détectée.') + '\n');
  renameSync(temporary, join(dir, 'transcript.txt'));
  return true;
}
