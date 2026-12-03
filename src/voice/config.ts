import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const genericProfilePath = fileURLToPath(new URL('../../profiles/generique/voice.json', import.meta.url));

export function readVoiceConfig(path: string) {
  const config = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  if (config.campaign !== 'generique' || path === genericProfilePath) return config;
  const { applicationId, tokenEnv } = JSON.parse(readFileSync(genericProfilePath, 'utf8'));
  return { ...config, applicationId, tokenEnv };
}
