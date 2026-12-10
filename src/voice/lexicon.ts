import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { genericProfilePath } from './config.js';
import { resolveCampaignProfile } from '../campaign/profile.js';

function term(value: unknown, optional = false) {
  const clean = typeof value === 'string' ? value.trim() : null;
  if (clean === null || (!optional && !clean) || clean.length > 100 || /[,\p{Cc}]/u.test(clean)) {
    throw new Error('Saisis un mot ou un nom de 100 caractères maximum, sans virgule ni retour à la ligne.');
  }
  return clean;
}

// Compare spelling conservatively across case and Unicode presentation variants.
const spelling = (value: string) => value.normalize('NFKC').toLowerCase().replaceAll('ß', 'ss').replaceAll('ς', 'σ');

export function addCampaignTerm(path: string, campaign: string, input: { word: unknown; alias?: unknown; scope?: string }) {
  const root = resolve('local');
  const profile = resolveCampaignProfile(path);
  const local = relative(root, profile);
  const isLocal = local && !isAbsolute(local) && local !== '..' && !local.startsWith('..' + sep);
  if ((!isLocal && profile !== genericProfilePath) ||
      realpathSync(profile) !== profile) throw new Error('Profil de campagne indirect ou hors périmètre.');
  if (!/^[a-z][a-z0-9-]{0,40}$/.test(campaign)) throw new Error('Campagne invalide.');
  const scope = input?.scope ?? 'campaign';
  if (scope !== 'campaign' && scope !== 'general') throw new Error('Portée du lexique invalide.');

  const word = term(input?.word);
  const alias = term(input?.alias ?? '', true);
  const config = JSON.parse(readFileSync(profile, 'utf8').replace(/^\uFEFF/, ''));
  if (config.campaign !== campaign) throw new Error('Le profil de campagne a changé.');
  const options = scope === 'general' ? {} : config.transcription ?? {};
  const target = scope === 'general' ? resolve(root, 'transcription-lexicon.json') :
    resolve(root, 'campaigns', campaign, 'transcription-lexicon.json');
  for (const dir of [root, resolve(root, 'campaigns'), dirname(target)]) {
    if (existsSync(dir) && realpathSync(dir) !== dir) throw new Error('Dossier du lexique indirect.');
  }
  if (existsSync(target) && realpathSync(target) !== target) throw new Error('Lexique indirect.');
  const stored = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8').replace(/^\uFEFF/, '')) : {};
  const lexicon: string[] = [];
  const entries: [string, string][] = [];
  for (const source of [options, stored]) {
    const words = source.lexicon ?? [], aliases = source.aliases ?? {};
    if (!Array.isArray(words) || !words.every(value => typeof value === 'string') ||
        typeof aliases !== 'object' || Array.isArray(aliases)) throw new Error('Le lexique existant doit être corrigé avant cet ajout.');
    lexicon.push(...words);
    entries.push(...Object.entries<string>(aliases));
  }
  if (entries.some(([, value]) => !lexicon.includes(value))) {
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
  }
  stored.lexicon = [...new Set([...(stored.lexicon ?? []), official])];
  if (addedAlias) stored.aliases = { ...stored.aliases, [addedAlias]: official };
  else stored.aliases ??= {};
  mkdirSync(dirname(target), { recursive: true });
  const temporary = resolve(dirname(target), randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(stored, null, 2) + '\n', { flag: 'wx' });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return { word: official, alias: addedAlias };
}
