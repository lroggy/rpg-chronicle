import { record } from './bot.js';
import { exportSession } from './export.js';
import { processSession } from './process.js';

try {
  const [action, path, session] = process.argv.slice(2);
  if (action === 'record' && path) await record(path);
  else if (action === 'export' && path) exportSession(path);
  else if (action === 'process' && path && session) {
    if (!await processSession(path, session)) console.log('Session terminée sans piste audio.');
  } else throw new Error('Usage : voice record <configuration.json>, voice export <dossier-session> ou voice process <configuration.json> <session>');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Échec du prototype vocal');
  process.exitCode = 1;
}
