const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { test } = require('@jest/globals');

test('moteur Knight, modales Discord, panneaux, historique et emojis', () => {
  const result = spawnSync(process.execPath, ['--test', join(__dirname, 'fixtures', 'knight-dice.cjs')], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stdout + result.stderr);
});
