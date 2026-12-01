import { record } from './bot.js';
import { exportSession } from './export.js';

try {
  const [action, path] = process.argv.slice(2);
  if (action === 'record' && path) await record(path);
  else if (action === 'export' && path) exportSession(path);
  else throw new Error('Usage : voice record <configuration.json> ou voice export <dossier-session>');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Échec du prototype vocal');
  process.exitCode = 1;
}
