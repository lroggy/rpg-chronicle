import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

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

export async function readMusicLibrary(directory: string): Promise<MusicNode[] | null> {
  for (const filename of ['musiques.json', 'musique.json']) {
    let source: string;
    try { source = await readFile(join(directory, filename), 'utf8'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw new Error('Impossible de lire ' + filename + '.', { cause: error });
    }
    let data: unknown;
    try { data = JSON.parse(source.replace(/^\uFEFF/, '')); }
    catch (error) { throw new Error('Le fichier ' + filename + ' contient du JSON invalide.', { cause: error }); }
    try { return (Array.isArray(data) ? data : [data]).map(parseNode); }
    catch (error) { throw new Error(filename + ' : ' + (error as Error).message, { cause: error }); }
  }
  return null;
}
