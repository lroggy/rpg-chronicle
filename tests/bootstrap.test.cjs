const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { expect, test } = require('@jest/globals');
const { name, version } = require('../package.json');

test('the compiled entry point reports the package version', () => {
  const entryPoint = join(__dirname, '../dist/index.js');
  const output = execFileSync(process.execPath, [entryPoint], { encoding: 'utf8' });

  expect(output.trim()).toBe(`${name} ${version}`);
});
