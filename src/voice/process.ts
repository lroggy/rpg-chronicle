import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { captureState, readJournal } from './journal.js';
import { writeCorrectedTranscript, writeDialogue } from './dialogue.js';
import { exportSession } from './export.js';
import { readCampaignProfile, resolveCampaignProfile } from '../campaign/profile.js';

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

function transcribe(python: string, config: string, id: string) {
  const args = ['transcription/transcribe.py', config, id];
  if (!process.send) return run(python, args);
  return new Promise<void>((ok, fail) => {
    const child = spawn(python, [...args, '--progress'], {
      stdio: ['inherit', 'pipe', 'inherit'], windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    const lines = createInterface({ input: child.stdout });
    lines.on('line', line => {
      const progress = /^RPG_WHISPER\t([a-z0-9_-]+)\t(cpu|cuda)\t(\d+)\t(\d+)$/i.exec(line);
      if (!progress) {
        process.stdout.write(line + '\n');
        return;
      }
      const [, model, device, track, total] = progress;
      const mode = device === 'cuda' ? 'GPU (CUDA)' : 'CPU';
      const stage = Number(track) ? 'Piste ' + track + ' sur ' + total : 'Chargement du modèle';
      process.send?.('Whisper ' + model.replace(/^faster-whisper-/, '') + ' · ' + mode + ' · ' + stage);
    });
    child.once('error', fail);
    child.once('close', code => code === 0 ? ok() : fail(new Error(`Traitement interrompu (code ${code})`)));
  });
}

export async function processSession(config: string, id: string, recover = false) {
  config = resolveCampaignProfile(config);
  const { campaign } = readCampaignProfile(config);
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
  process.send?.('Transcription locale en cours');
  const python = resolve('.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  await transcribe(python, config, id);
  process.send?.('Écriture du dialogue');
  writeDialogue(dir);
  writeCorrectedTranscript(campaign, id);
  return true;
}
