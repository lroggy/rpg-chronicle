import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { campaignFileName, canonicalCampaign, directPath, existingCampaignProfile, jsonProfile,
  legacyCampaignNames, localCampaignRoot, writeProfile } from './profile.js';

export function migrateCampaigns() {
  const root = localCampaignRoot();
  const migrated: string[] = [];
  if (!existsSync(root)) return { migrated };
  directPath(root);
  const archive = resolve('local', 'config-backups', 'campaign-json-' + randomUUID());
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[a-z][a-z0-9-]{0,40}$/.test(entry.name)) continue;
    const directory = directPath(join(root, entry.name));
    const source = existingCampaignProfile(directory);
    if (!source) continue;
    const previous = [...legacyCampaignNames, 'participants.json'].map(name => ({ name, file: join(directory, name) }))
      .filter(({ file }) => existsSync(file));
    if (!previous.length) continue;
    const original = readFileSync(source, 'utf8');
    const profile = JSON.parse(original.replace(/^\uFEFF/, ''));
    if (profile.campaign !== entry.name) throw new Error('Le nom du dossier ne correspond pas au profil ' + entry.name + '.');
    const roster = previous.find(({ name }) => name === 'participants.json');
    const updated = canonicalCampaign({ ...profile,
      participants: profile.participants ?? (roster ? jsonProfile(roster.file) : {}),
    });
    const backup = join(archive, entry.name);
    mkdirSync(backup, { recursive: true });
    directPath(backup);
    for (const { name, file } of previous) {
      copyFileSync(directPath(file), join(backup, name), constants.COPYFILE_EXCL);
    }
    const target = join(directory, campaignFileName);
    if (source === target) copyFileSync(source, join(backup, campaignFileName), constants.COPYFILE_EXCL);
    const unchanged = () => {
      if (existingCampaignProfile(directory) !== source || readFileSync(source, 'utf8') !== original ||
          previous.some(({ name, file }) => !readFileSync(file).equals(readFileSync(join(backup, name))))) {
        throw new Error('Le profil ' + entry.name + ' a changé pendant la migration.');
      }
    };
    writeProfile(target, updated, unchanged);
    for (const { name, file } of previous) {
      if (!readFileSync(directPath(file)).equals(readFileSync(join(backup, name)))) {
        throw new Error('Ancien fichier modifié pendant la migration du profil ' + entry.name + '.');
      }
      unlinkSync(file);
    }
    migrated.push(entry.name);
  }
  return { migrated, archive: migrated.length ? archive : undefined };
}
