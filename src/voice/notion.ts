import { randomUUID } from 'node:crypto';
import { linkSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readReports } from './reports.js';
import { transcriptSource } from './review.js';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const keyProperty = 'RPG Chronicle ID';
const stateFile = 'notion-publication.json';
export interface Destination {
  dataSourceId: string;
  tokenEnv: string;
  titleProperty: string;
  label: string;
}
interface Publication { dataSourceId: string; pageId?: string; version?: string; publishedAt?: string }

export function notionDestination(value: unknown): Destination | undefined {
  if (!value || typeof value !== 'object') return;
  const config = value as Partial<Destination>;
  if (typeof config.dataSourceId !== 'string' || !uuid.test(config.dataSourceId) ||
      typeof config.tokenEnv !== 'string' || !/^RPG_NOTION_TOKEN_[A-Z0-9_]+$/.test(config.tokenEnv) ||
      typeof config.label !== 'string' || !config.label.trim()) throw new Error('Destination Notion invalide.');
  const titleProperty = config.titleProperty ?? 'Name';
  if (typeof titleProperty !== 'string' || !titleProperty.trim() || titleProperty === keyProperty) {
    throw new Error('Propriété de titre Notion invalide.');
  }
  return { dataSourceId: config.dataSourceId.toLowerCase(), tokenEnv: config.tokenEnv, titleProperty, label: config.label };
}

function readState(directory: string): Publication | undefined {
  const file = join(directory, stateFile);
  try {
    if (realpathSync(file) !== file) throw new Error('Journal de publication indirect.');
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
}

function writeState(directory: string, value: Publication, claim = false) {
  const file = join(directory, stateFile);
  const temp = join(directory, randomUUID() + '.tmp');
  try {
    writeFileSync(temp, JSON.stringify(value) + '\n', { flag: 'wx', flush: true });
    if (claim) linkSync(temp, file);
    else renameSync(temp, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Une publication est déjà en cours. Recharge la page.', { cause: error });
    throw error;
  } finally {
    rmSync(temp, { force: true });
  }
}

export function publicationStatus(campaign: string, id: string, destination?: Destination) {
  if (!destination) return;
  const { directory } = transcriptSource(campaign, id);
  const current = readState(directory);
  return {
    label: destination.label, ready: Boolean(process.env[destination.tokenEnv]),
    pending: !!current && !current.publishedAt,
    version: current?.version,
    url: current?.publishedAt && current.pageId && uuid.test(current.pageId)
      ? 'https://www.notion.so/' + current.pageId.replaceAll('-', '') : undefined,
  };
}

class NotionHttpError extends Error {
  constructor(readonly status: number) { super(`Notion a refusé la requête (HTTP ${status}).`); }
}

export async function publishNotion(campaign: string, id: string, destination: Destination, version: string) {
  const token = process.env[destination.tokenEnv];
  if (!token) throw new Error('Jeton Notion absent du fichier .env.');
  const { directory } = transcriptSource(campaign, id);
  const approved = () => {
    const { report } = readReports(campaign, id);
    if (!report || report.stale || report.version !== version || !report.docs.facts.approvedAt || !report.docs.story.approvedAt) {
      throw new Error('Valide les deux textes actuels avant de publier.');
    }
    return report.docs;
  };
  approved();
  let current = readState(directory);
  if (current && current.dataSourceId !== destination.dataSourceId) throw new Error('La destination Notion de cette séance a changé.');
  const request = async (path: string, method: string, body: object) => {
    const response = await fetch('https://api.notion.com/v1/' + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(20000), body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + token, 'Notion-Version': '2026-12-01', 'Content-Type': 'application/json' },
    }).catch(() => { throw new Error('Notion ne répond pas. Réessaie depuis le bilan.'); });
    if (!response.ok) throw new NotionHttpError(response.status);
    return response.json();
  };

  const sessionKey = campaign + ':' + id;
  const listing = await request('data_sources/' + destination.dataSourceId + '/query', 'POST', {
    filter: { property: keyProperty, rich_text: { equals: sessionKey } }, page_size: 2,
  });
  if (!Array.isArray(listing.results) || listing.has_more || listing.results.length > 1) {
    throw new Error('La recherche Notion ne renvoie pas une page unique.');
  }
  let pageId = listing.results[0]?.id;
  if (pageId && (typeof pageId !== 'string' || !uuid.test(pageId))) throw new Error('Identifiant de page Notion invalide.');
  if (current?.pageId && current.pageId !== pageId) throw new Error('La page Notion publiée est introuvable ou déplacée.');
  if (!pageId) {
    if (current) throw new Error('Création précédente incertaine. Vérifie la source Notion puis relance la recherche.');
    approved();
    current = { dataSourceId: destination.dataSourceId };
    writeState(directory, current, true);
    try {
      const created = await request('pages', 'POST', {
        parent: { type: 'data_source_id', data_source_id: destination.dataSourceId },
        properties: {
          [destination.titleProperty]: { title: [{ text: { content: 'Session ' + id.slice(0, 8) } }] },
          [keyProperty]: { rich_text: [{ text: { content: sessionKey } }] },
        },
      });
      pageId = created.id;
      if (typeof pageId !== 'string' || !uuid.test(pageId)) throw new Error('Création Notion non confirmée.');
    } catch (error) {
      if (error instanceof NotionHttpError && [400, 401, 403, 404, 429].includes(error.status)) {
        rmSync(join(directory, stateFile), { force: true });
      }
      throw error;
    }
  }

  const docs = approved();
  writeState(directory, { ...current, dataSourceId: destination.dataSourceId, pageId });
  await request('pages/' + pageId + '/markdown', 'PATCH', {
    type: 'replace_content', replace_content: {
      new_str: '## Compte-rendu factuel\n\n' + docs.facts.text + '\n\n## Chronique\n\n' + docs.story.text,
    },
  });
  writeState(directory, { dataSourceId: destination.dataSourceId, pageId, version, publishedAt: new Date().toISOString() });
  return publicationStatus(campaign, id, destination);
}
