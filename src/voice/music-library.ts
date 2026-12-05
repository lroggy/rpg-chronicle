import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

type MusicNode = { label: string; children: MusicNode[] } | { label: string; url: string };

function parseNode(input: unknown): MusicNode {
  if (!input || typeof input !== 'object') throw new Error('Entrée musicale invalide.');
  const { label, children, url } = input as Record<string, unknown>;
  if (typeof label !== 'string' || !label.trim()) throw new Error('Le champ label est obligatoire.');
  if (Array.isArray(children) && url === undefined) return { label: label.trim(), children: children.map(parseNode) };
  if (typeof url === 'string' && children === undefined) {
    const address = URL.parse(url.trim());
    if (address?.protocol === 'https:' && !address.username && !address.password && !address.port &&
        /^(?:[\w-]+\.)*youtube\.com$|^youtu\.be$/.test(address.hostname)) {
      return { label: label.trim(), url: address.href };
    }
  }
  throw new Error('Chaque entrée doit contenir un dossier children ou une URL YouTube en HTTPS.');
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
