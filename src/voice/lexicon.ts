import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

function term(value: unknown, optional = false) {
  const clean = typeof value === 'string' ? value.trim() : null;
  if (clean === null || (!optional && !clean) || clean.length > 100 || /[,\p{Cc}]/u.test(clean)) {
    throw new Error('Saisis un mot ou un nom de 100 caractères maximum, sans virgule ni retour à la ligne.');
  }
  return clean;
}

// Compare spelling conservatively across case and Unicode presentation variants.
const spelling = (value: string) => value.normalize('NFKC').toLowerCase().replaceAll('ß', 'ss').replaceAll('ς', 'σ');

export function addCampaignTerm(path: string, campaign: string, input: { word: unknown; alias?: unknown }) {
  const root = resolve('local');
  const target = resolve(path);
  const local = relative(root, target);
  if (!local || isAbsolute(local) || local === '..' || local.startsWith('..' + sep) ||
      realpathSync(target) !== target) throw new Error('Seul un profil de campagne local peut être modifié.');

  const word = term(input?.word);
  const alias = term(input?.alias ?? '', true);
  const config = JSON.parse(readFileSync(target, 'utf8').replace(/^\uFEFF/, ''));
  if (config.campaign !== campaign) throw new Error('Le profil de campagne a changé.');
  const options = config.transcription ?? {};
  const lexicon: string[] = options.lexicon ?? [];
  const aliases = options.aliases ?? {};
  const entries = Object.entries<string>(aliases);
  if (!Array.isArray(lexicon) || !lexicon.every(value => typeof value === 'string') ||
      typeof aliases !== 'object' || Array.isArray(aliases) || entries.some(([, value]) => !lexicon.includes(value))) {
    throw new Error('Le lexique existant doit être corrigé avant cet ajout.');
  }
  const official = lexicon.find(value => spelling(value) === spelling(word)) ?? word;
  if (entries.some(([variant, value]) => spelling(variant) === spelling(official) && value !== official)) {
    throw new Error('Cette graphie est déjà une variante d’un autre terme.');
  }
  let addedAlias = '';
  if (alias && spelling(alias) !== spelling(official)) {
    if (lexicon.some(value => spelling(value) === spelling(alias)) ||
        entries.some(([variant, value]) => spelling(variant) === spelling(alias) && value !== official)) {
      throw new Error('Cette variante appartient déjà à un autre terme.');
    }
    const existing = entries.find(([variant]) => spelling(variant) === spelling(alias));
    addedAlias = existing?.[0] ?? alias;
    if (!existing) entries.push([alias, official]);
  }
  if (!lexicon.includes(official)) lexicon.push(official);
  config.transcription = { ...options, lexicon, aliases: Object.fromEntries(entries) };
  const temporary = resolve(dirname(target), randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return { word: official, alias: addedAlias };
}
