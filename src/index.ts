import { readFileSync } from 'node:fs';

const metadata: { name: string; version: string } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);

console.log(`${metadata.name} ${metadata.version}`);
