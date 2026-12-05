import { readReports } from './reports.js';
import { sessionList } from './summary.js';

function words(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export async function searchCampaignMemory(campaign: string, query: string) {
  if (query.length > 120) throw new Error('La recherche est limitée à 120 caractères.');
  const terms = [...new Set(words(query))];
  if (query.trim() && !terms.length) throw new Error('Saisis au moins un mot à rechercher.');

  const results: { id: string; date: string; approvedAt: string; excerpts: string[] }[] = [];
  let unavailable = 0;
  for (const session of await sessionList(campaign)) {
    try {
      const { report } = readReports(campaign, session.id);
      if (!report || report.stale) continue;
      const { text, approvedAt } = report.docs.facts;
      if (!approvedAt || !Number.isFinite(Date.parse(approvedAt))) continue;

      const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const excerpts = lines.filter(line => {
        const tokens = new Set(words(line));
        return terms.every(term => tokens.has(term));
      }).slice(0, 3);
      if (!excerpts.length) continue;
      results.push({ id: session.id, date: session.date, approvedAt, excerpts });
      if (results.length === 20) break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') unavailable++;
    }
  }
  return { results, unavailable };
}
