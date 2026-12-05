const { app, BaseWindow, Menu, session, View, WebContentsView, ipcMain } = require('electron');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { workspacePages } = require('./workspace-pages.cjs');
const { applyMediaVolume, fadeDuration } = require('./media-volume.cjs');

const homepage = 'https://www.youtube.com/';
const origin = new URL(app.commandLine.getSwitchValue('ambiance-origin'));
if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port ||
    origin.href !== origin.origin + '/') throw new Error('Adresse de régie invalide.');
const controlUrl = origin.origin + '/';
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

if (!app.requestSingleInstanceLock()) app.exit(2);
else {
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const partition = 'persist:ambiance';
    const browserSession = session.fromPartition(partition);
    const preferences = { partition, sandbox: true, contextIsolation: true, nodeIntegration: false };
    const window = new BaseWindow({ width: 1100, height: 800, minWidth: 820, minHeight: 450,
      title: 'RPG Chronicle · Régie vocale' });
    const dashboard = new WebContentsView({ webPreferences: {
      ...preferences, backgroundThrottling: false, preload: join(__dirname, 'preload.cjs'),
    } });
    const tab = new WebContentsView({ webPreferences: { ...preferences, backgroundThrottling: false } });
    const frame = new View();
    frame.setVisible(false);
    const control = dashboard.webContents;
    const site = tab.webContents;
    window.contentView.addChildView(dashboard);
    window.contentView.addChildView(frame);
    frame.addChildView(tab);
    function layout() {
      const { width, height } = window.getContentBounds();
      dashboard.setBounds({ x: 0, y: 0, width, height });
    }
    window.on('resize', layout);
    layout();
    const focusDashboard = () => {
      if (window.isDestroyed()) return;
      if (window.isMinimized()) window.restore();
      window.focus();
    };

    // Both views need the same Chromium session for tab capture. Only the local
    // dashboard may reach the regie, invoke native commands or request capture.
    const isDashboard = (address) => {
      const url = URL.parse(address);
      return url?.origin === origin.origin && url.pathname === '/';
    };
    const isDashboardFrame = (source) => source === control.mainFrame && isDashboard(source?.url);
    browserSession.webRequest.onBeforeRequest((request, respond) => {
      const sameOrigin = URL.parse(request.url)?.origin === origin.origin;
      respond({ cancel: sameOrigin && request.webContentsId !== control.id });
    });
    browserSession.setPermissionCheckHandler((contents, permission) =>
      contents === control && permission === 'display-capture' && isDashboard(control.getURL()));
    browserSession.setPermissionRequestHandler((contents, permission, respond) =>
      respond(contents === control && permission === 'display-capture' && isDashboard(control.getURL())));
    browserSession.setDisplayMediaRequestHandler((request, respond) => {
      if (!isDashboardFrame(request.frame) ||
          !request.userGesture || !request.audioRequested || !request.videoRequested ||
          site.isDestroyed() || !youtubeAddress(site.getURL())) { respond(null); return; }
      const frame = site.mainFrame;
      respond({ audio: frame, video: frame, enableLocalEcho: false });
    });

    control.on('will-frame-navigate', event => { if (!isDashboard(event.url)) event.preventDefault(); });
    control.on('will-redirect', event => { if (!isDashboard(event.url)) event.preventDefault(); });
    control.setWindowOpenHandler(workspacePages(origin.origin, focusDashboard));
    site.on('will-navigate', event => { if (!youtubeAddress(event.url)) event.preventDefault(); });
    site.on('will-redirect', event => { if (event.isMainFrame && !youtubeAddress(event.url)) event.preventDefault(); });
    let loaded = false;
    let ambianceVolume = null;
    let navigation = 0;
    let fadeOnLoad = false;
    const navigate = async (input) => {
      const url = youtubeAddress(input);
      if (!url) throw new Error('Saisis une URL HTTPS YouTube ou Google Connexion.');
      const request = ++navigation;
      const transition = loaded;
      loaded = true;
      if (transition && !site.isLoadingMainFrame()) {
        await Promise.race([applyMediaVolume(site, ambianceVolume, 'out'), delay(fadeDuration + 400, undefined, { ref: false })]);
      }
      if (request !== navigation || site.isDestroyed()) return;
      fadeOnLoad = transition;
      try { await site.loadURL(url); }
      catch (problem) {
        if (request !== navigation) return;
        fadeOnLoad = false;
        void applyMediaVolume(site, ambianceVolume, 'restore');
        throw problem;
      }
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
    const updateDocumentVolume = () => {
      const action = fadeOnLoad ? 'in' : 'volume';
      fadeOnLoad = false;
      void applyMediaVolume(site, ambianceVolume, action);
    };
    site.on('dom-ready', updateDocumentVolume);
    site.on('did-navigate-in-page', event => {
      if (event.isMainFrame && fadeOnLoad) updateDocumentVolume();
    });
    ipcMain.on('ambiance:volume', (event, percent) => {
      if (event.sender !== control || !isDashboardFrame(event.senderFrame) ||
          !Number.isInteger(percent) || percent < 0 || percent > 100) return;
      ambianceVolume = percent;
      void applyMediaVolume(site, ambianceVolume);
    });
    ipcMain.handle('ambiance:navigate', async (event, url) => {
      if (event.sender !== control || !isDashboardFrame(event.senderFrame)) {
        throw new Error('Navigation non autorisée.');
      }
      await navigate(url);
    });
    ipcMain.on('ambiance:position', (event, bounds) => {
      if (event.sender !== control || !isDashboardFrame(event.senderFrame)) return;
      if (!bounds) { frame.setVisible(false); return; }
      const { x, y, width, height } = bounds;
      if (![x, y, width, height].every(Number.isSafeInteger) || width < 1 || height < 1 || width > 10000 || height > 10000) return;
      const viewport = dashboard.getBounds();
      const left = Math.max(0, x), top = Math.max(0, y);
      const right = Math.min(viewport.width, x + width), bottom = Math.min(viewport.height, y + height);
      if (right <= left || bottom <= top) { frame.setVisible(false); return; }
      frame.setBounds({ x: left, y: top, width: right - left, height: bottom - top });
      tab.setBounds({ x: x - left, y: y - top, width, height });
      frame.setVisible(true);
      if (!loaded) void navigate(homepage).catch(() => {});
    });
    app.on('second-instance', focusDashboard);
    window.on('closed', () => {
      if (!site.isDestroyed()) site.close();
      if (!control.isDestroyed()) control.close();
      app.quit();
    });
    void control.loadURL(controlUrl).catch(() => app.quit());
  }).catch(() => app.exit(1));
}
