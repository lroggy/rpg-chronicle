import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { transcriptSource, transcriptRevision } from './review.js';

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function localRead(directory: string, name: string) {
  const file = join(directory, name);
  try {
    if (realpathSync(file) !== file) throw new Error('Fichier indirect');
    return readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

type Document = { text: string; approvedAt?: string };
type Documents = Record<'facts' | 'story', Document>;
interface Draft {
  chronique: string;
  faits: { kind: string; fact: string; sources: number[] }[];
  segments: { id: number; startMs: number }[];
  transcriptRevision?: string;
  corrections?: number;
}

function reportState(campaign: string, id: string) {
  const input = transcriptSource(campaign, id);
  const { directory } = input;
  const source = transcriptRevision(directory, input.segments);
  const raw = localRead(directory, 'chronicle.json');
  if (!raw) return { directory, corrections: source.corrected, report: null };
  const draft: Draft = JSON.parse(raw);
  const draftId = digest(raw);
  const name = 'report-review-' + draftId + '.json';
  const review = localRead(directory, name);
  const docs: Documents = review ? JSON.parse(review) : {
    facts: { text: draft.faits.map(f => '- **' + f.kind + '** · ' + f.fact +
      ' [répliques ' + f.sources.join(', ') + ']').join('\n') || 'Aucun fait de jeu relevé.' },
    story: { text: draft.chronique },
  };
  return { directory, corrections: source.corrected, report: {
    draftId, version: digest(JSON.stringify(docs)), stale: draft.transcriptRevision !== source.revision,
    corrections: draft.corrections, docs, sources: draft.segments.map(s => ({ id: s.id, startMs: s.startMs })), name,
  }};
}

export function readReports(campaign: string, id: string) {
  const { corrections, report } = reportState(campaign, id);
  return { corrections, report };
}

export function saveReport(campaign: string, id: string, input: {
  draftId: string; version: string; kind: string; text: string; approve?: boolean;
}) {
  const { directory, report } = reportState(campaign, id);
  if (!report || input?.draftId !== report.draftId || input.version !== report.version) {
    throw new Error('Les brouillons ont changé. Recharge la page.');
  }
  if (input.kind !== 'facts' && input.kind !== 'story') throw new Error('Type de compte-rendu invalide.');
  if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 200000) {
    throw new Error('Le texte doit contenir entre 1 et 200 000 caractères.');
  }
  if (input.approve === true && report.stale) throw new Error('Régénère les brouillons depuis la transcription actuelle avant de valider.');
  report.docs[input.kind] = { text: input.text.trim(), approvedAt: input.approve === true ? new Date().toISOString() : undefined };
  const temporary = join(directory, randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(report.docs, null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, join(directory, report.name));
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return readReports(campaign, id);
}
