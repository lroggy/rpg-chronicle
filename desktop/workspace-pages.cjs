const { BrowserWindow, session, shell } = require('electron');

const routes = new Set(['/review', '/transcript-view', '/reports', '/memory']);
const partition = 'workspace-pages';

function workspacePages(origin, focusDashboard) {
  const workspaceSession = session.fromPartition(partition);

  function localUrl(url) {
    return url?.origin === origin && !url.username && !url.password;
  }

  function isPage(url) {
    return localUrl(url) && routes.has(url.pathname);
  }

  function canCopy(contents, permission) {
    const url = URL.parse(contents?.getURL());
    return permission === 'clipboard-sanitized-write' && localUrl(url) && url.pathname === '/transcript-view';
  }
  workspaceSession.setPermissionCheckHandler(canCopy);
  workspaceSession.setPermissionRequestHandler((contents, permission, respond) => respond(canCopy(contents, permission)));

  function open(address) {
    const page = new BrowserWindow({
      width: 1120, height: 800, minWidth: 620, minHeight: 450, show: false,
      backgroundColor: '#171e25', title: 'RPG Chronicle',
      webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    const contents = page.webContents;
    contents.on('will-frame-navigate', event => {
      const target = URL.parse(event.url);
      if (event.isMainFrame && isPage(target)) return;
      event.preventDefault();
      if (event.isMainFrame && localUrl(target) && target.pathname === '/') focusDashboard();
    });
    contents.on('will-redirect', event => {
      if (!event.isMainFrame || !isPage(URL.parse(event.url))) event.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      const target = URL.parse(url);
      const current = URL.parse(contents.getURL());
      if (localUrl(current) && current.pathname === '/reports' && target?.protocol === 'https:' &&
          !target.username && !target.password && !target.port &&
          /(^|\.)notion\.(so|com|site)$/.test(target.hostname)) {
        void shell.openExternal(target.href).catch(() => {});
        return { action: 'deny' };
      }
      return handlePopup({ url });
    });
    page.once('ready-to-show', () => page.show());
    void page.loadURL(address.href).catch(() => { if (!page.isDestroyed()) page.destroy(); });
  }

  function handlePopup({ url }) {
    const target = URL.parse(url);
    if (isPage(target)) open(target);
    else if (localUrl(target) && target.pathname === '/') focusDashboard();
    else if (target?.origin === 'https://discord.com' && !target.username && !target.password &&
        !target.search && !target.hash && /^\/channels\/(?:\d{17,20}\/){2}\d{17,20}$/.test(target.pathname)) {
      void shell.openExternal(target.href).catch(() => {});
    }
    return { action: 'deny' };
  }

  return handlePopup;
}

module.exports = { workspacePages };
