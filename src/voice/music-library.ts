import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { audioSource } from '../../desktop/audio-source.cjs';

type MusicNode = { label: string; children: MusicNode[] } | { label: string; url: string; durationSeconds?: number };

function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function parseNode(input: unknown): MusicNode {
  if (!input || typeof input !== 'object') throw new Error('Entrée musicale invalide.');
  const { label, children, url, durationSeconds } = input as Record<string, unknown>;
  if (typeof label !== 'string' || !label.trim()) throw new Error('Le champ label est obligatoire.');
  if (Array.isArray(children) && url === undefined) return { label: label.trim(), children: children.map(parseNode) };
  if (typeof url === 'string' && children === undefined) {
    const address = audioSource(url);
    if (address) {
      if (durationSeconds === undefined) return { label: label.trim(), url: address.href };
      if (!isDuration(durationSeconds)) throw new Error('Durée musicale invalide.');
      return { label: label.trim(), url: address.href, durationSeconds };
    }
  }
  throw new Error('Chaque entrée doit contenir un dossier children ou une URL web en HTTPS.');
}

const hash = (source: string) => createHash('sha256').update(source).digest('hex');

function libraryFile(directory: string) {
  const folder = resolve(directory);
  const actualFolder = realpathSyncOrMissing(folder);
  if (actualFolder && actualFolder !== folder) throw new Error('Dossier de musiques indirect.');
  for (const filename of ['musiques.json', 'musique.json']) {
    const path = join(folder, filename);
    let source: string;
    try {
      const actualPath = realpathSyncOrMissing(path);
      if (!actualPath) continue;
      if (actualPath !== path) throw new Error('Fichier indirect.');
      source = readFileSync(path, 'utf8');
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw new Error('Impossible de lire ' + filename + '.', { cause: error });
    }
    let data: unknown;
    try { data = JSON.parse(source.replace(/^\uFEFF/, '')); }
    catch (error) { throw new Error('Le fichier ' + filename + ' contient du JSON invalide.', { cause: error }); }
    try {
      const entries: unknown[] = Array.isArray(data) ? data : [data];
      return { path, array: Array.isArray(data), revision: hash(source), nodes: entries.map(parseNode) };
    }
    catch (error) { throw new Error(filename + ' : ' + (error as Error).message, { cause: error }); }
  }
  return { path: join(folder, 'musiques.json'), array: false, revision: null, nodes: null };
}

function realpathSyncOrMissing(path: string) {
  try { return realpathSync(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

export function readMusicLibrary(directory: string) {
  const { nodes, revision } = libraryFile(directory);
  return { nodes, revision };
}

export function saveMusicLibrary(directory: string, input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Bibliothèque musicale invalide.');
  const { revision, nodes } = input as Record<string, unknown>;
  if (!Array.isArray(nodes)) throw new Error('Arborescence musicale invalide.');
  const checked = nodes.map(parseNode);
  const current = libraryFile(directory);
  if (revision !== current.revision) {
    throw new Error('Le fichier de musiques a été modifié. Actualise la bibliothèque avant de réessayer.');
  }
  const source = JSON.stringify(!current.array && checked.length === 1 ? checked[0] : checked, null, 2) + '\n';
  const temporary = current.path + '.' + randomUUID() + '.tmp';
  mkdirSync(directory, { recursive: true });
  if (realpathSync(directory) !== resolve(directory)) throw new Error('Dossier de musiques indirect.');
  try {
    writeFileSync(temporary, source, { flag: 'wx' });
    renameSync(temporary, current.path);
  } finally { rmSync(temporary, { force: true }); }
  return { revision: hash(source) };
}

export function rememberMusicDuration(directory: string, input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('Durée musicale invalide.');
  const { url, durationSeconds, revision } = input as Record<string, unknown>;
  const address = audioSource(url);
  if (!address || !isDuration(durationSeconds)) throw new Error('Durée musicale invalide.');
  const current = readMusicLibrary(directory);
  if (!current.nodes || current.revision !== revision) throw new Error('La bibliothèque musicale a changé.');
  let changed = false;
  const visit = (nodes: MusicNode[]) => {
    for (const node of nodes) {
      if ('children' in node) visit(node.children);
      else if (node.url === address.href && node.durationSeconds === undefined) {
        node.durationSeconds = durationSeconds;
        changed = true;
      }
    }
  };
  visit(current.nodes);
  return changed ? saveMusicLibrary(directory, current) : { revision: current.revision };
}
