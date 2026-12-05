const { app, BaseWindow, Menu, session, WebContentsView, ipcMain } = require('electron');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');

const homepage = 'https://www.youtube.com/';
const origin = new URL(app.commandLine.getSwitchValue('ambiance-origin'));
if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port ||
    origin.href !== origin.origin + '/') throw new Error('Adresse de régie invalide.');
const controlUrl = origin.origin + '/ambiance/desktop';
const profile = join(__dirname, '../local/ambiance-browser');
mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);

function youtubeAddress(input) {
  if (typeof input !== 'string' || input.length > 4096) return;
  const url = URL.parse(input);
  if (url?.protocol !== 'https:' || url.username || url.password || url.port) return;
  const host = url.hostname;
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be' ||
      host === 'accounts.google.com' || host === 'consent.google.com') return url.href;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const partition = 'persist:ambiance';
    const browserSession = session.fromPartition(partition);
    const preferences = { partition, sandbox: true, contextIsolation: true, nodeIntegration: false };
    const window = new BaseWindow({ width: 1100, height: 800, minWidth: 820, minHeight: 450,
      title: 'RPG Chronicle · Navigateur d’ambiance' });
    const toolbar = new WebContentsView({ webPreferences: { ...preferences, preload: join(__dirname, 'preload.cjs') } });
    const tab = new WebContentsView({ webPreferences: preferences });
    const control = toolbar.webContents;
    const site = tab.webContents;
    window.contentView.addChildView(toolbar);
    window.contentView.addChildView(tab);
    function layout() {
      const { width, height } = window.getContentBounds();
      const controlsHeight = 166;
      toolbar.setBounds({ x: 0, y: 0, width, height: controlsHeight });
      tab.setBounds({ x: 0, y: controlsHeight, width, height: height - controlsHeight });
    }
    window.on('resize', layout);
    layout();

    // Both views need the same Chromium session for tab capture. Only the local
    // toolbar may reach the regie, invoke native commands or request capture.
    browserSession.webRequest.onBeforeRequest((request, respond) => {
      const sameOrigin = URL.parse(request.url)?.origin === origin.origin;
      respond({ cancel: sameOrigin && request.webContentsId !== control.id });
    });
    browserSession.setPermissionCheckHandler((contents, permission) =>
      contents === control && permission === 'display-capture' && control.getURL() === controlUrl);
    browserSession.setPermissionRequestHandler((contents, permission, respond) =>
      respond(contents === control && permission === 'display-capture' && control.getURL() === controlUrl));
    browserSession.setDisplayMediaRequestHandler((request, respond) => {
      if (request.frame !== control.mainFrame || request.frame?.url !== controlUrl ||
          !request.userGesture || !request.audioRequested || !request.videoRequested ||
          site.isDestroyed() || !youtubeAddress(site.getURL())) { respond(null); return; }
      const frame = site.mainFrame;
      respond({ audio: frame, video: frame, enableLocalEcho: false });
    });

    control.on('will-frame-navigate', event => { if (event.url !== controlUrl) event.preventDefault(); });
    control.on('will-redirect', event => { if (event.url !== controlUrl) event.preventDefault(); });
    control.setWindowOpenHandler(() => ({ action: 'deny' }));
    site.on('will-navigate', event => { if (!youtubeAddress(event.url)) event.preventDefault(); });
    site.on('will-redirect', event => { if (event.isMainFrame && !youtubeAddress(event.url)) event.preventDefault(); });
    const navigate = async (input) => {
      const url = youtubeAddress(input);
      if (!url) throw new Error('Saisis une URL HTTPS YouTube ou Google Connexion.');
      await site.loadURL(url);
    };
    site.setWindowOpenHandler(({ url }) => {
      // The first prototype uses one tab, including links that ask for a new one.
      if (youtubeAddress(url)) setImmediate(() => void navigate(url).catch(() => {}));
      return { action: 'deny' };
    });
    const announceAddress = () => {
      if (!control.isDestroyed()) control.send('ambiance:address', site.getURL() || homepage);
    };
    site.on('did-navigate', announceAddress);
    site.on('did-navigate-in-page', announceAddress);
    control.on('did-finish-load', announceAddress);
    ipcMain.handle('ambiance:navigate', async (event, url) => {
      if (event.sender !== control || event.senderFrame?.url !== controlUrl || event.senderFrame !== control.mainFrame) {
        throw new Error('Navigation non autorisée.');
      }
      await navigate(url);
    });
    app.on('second-instance', () => { if (window.isMinimized()) window.restore(); window.focus(); });
    window.on('closed', () => {
      if (!site.isDestroyed()) site.close();
      if (!control.isDestroyed()) control.close();
      app.quit();
    });
    void control.loadURL(controlUrl).catch(() => app.quit());
    void navigate(homepage).catch(() => {});
  }).catch(() => app.exit(1));
}
