import { dashboard } from './dashboard.js';
import { record } from './bot.js';
import { exportSession } from './export.js';
import { processSession } from './process.js';
import { chronicle } from './chronicle.js';

try {
  const [action, path, session] = process.argv.slice(2);
  if (action === 'panel') await dashboard(path);
  else if (action === 'record' && path) await record(path);
  else if (action === 'export' && path) exportSession(path);
  else if (action === 'chronicle' && path && session) await chronicle(path, session);
  else if ((action === 'process' || action === 'recover') && path && session) {
    if (!await processSession(path, session, action === 'recover')) console.log('Session terminée sans piste audio.');
  } else throw new Error('Usage : voice panel [configuration.json], voice record <configuration.json>, voice export <dossier-session>, voice process, voice recover ou voice chronicle <configuration.json> <session>');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Échec du prototype vocal');
  process.exitCode = 1;
}
