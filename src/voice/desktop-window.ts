import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const systemVariables = new Set([
  'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE',
  'COMSPEC', 'PATH', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'LANG', 'DISPLAY',
  'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'XAUTHORITY',
]);

export async function openDesktopWindow(origin: string) {
  let executable: string;
  try { executable = require.resolve('electron/cli.js'); }
  catch { throw new Error('Electron est absent. Relance le lanceur RPG Chronicle pour installer les dépendances.'); }
  const entry = fileURLToPath(new URL('../../desktop/ambiance.cjs', import.meta.url));
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => systemVariables.has(name.toUpperCase())));
  const child = spawn(process.execPath, [executable, '--ambiance-origin=' + origin, entry],
    { env, windowsHide: true, stdio: 'inherit' });
  await once(child, 'spawn');
  child.unref();
  return child;
}
