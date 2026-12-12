const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { URL } = require('node:url');
const { createContext, runInContext, runInNewContext } = require('node:vm');
const { expect, test } = require('@jest/globals');
const { applyMediaVolume, fadeDuration } = require('../desktop/media-volume.cjs');
const { audioSource, isPublicWebHost } = require('../desktop/audio-source.cjs');
const { readMediaDuration } = require('../desktop/media-duration.cjs');

test('Ambiance apprend la durée de la vidéo sélectionnée sans retenir celle d’une publicité', async () => {
  const entry = 'https://youtu.be/aaaaaaaaaaa';
  let href = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
  let metadata = { content: 'PT1H2M18S' };
  let ad = true;
  const player = {
    classList: { contains: name => ad && name === 'ad-showing' },
    querySelector: () => ({ duration: 3634.8 }),
  };
  const document = {
    querySelector: selector => selector === 'link[rel="canonical"]' ? { href } : metadata,
    getElementById: () => player,
    querySelectorAll: () => [{ duration: Infinity }],
  };
  const contents = {
    getURL: () => href, isDestroyed: () => false, isLoadingMainFrame: () => false,
    executeJavaScriptInIsolatedWorld: async (_world, [{ code }]) =>
      runInNewContext(code, { URL, location: { href }, document }),
  };
  expect(await readMediaDuration(contents, entry)).toBe(3738);
  metadata = null;
  expect(await readMediaDuration(contents, entry)).toBeNull();
  ad = false;
  expect(await readMediaDuration(contents, entry)).toBe(3635);
  href = 'https://www.youtube.com/watch?v=bbbbbbbbbbb';
  expect(await readMediaDuration(contents, entry)).toBeNull();
  href = 'https://suno.com/song/fixture';
  expect(await readMediaDuration(contents, href)).toBeNull();
  document.querySelectorAll = () => [{ duration: 186.2 }];
  expect(await readMediaDuration(contents, href)).toBe(186);
});

test('Ambiance accepte les lecteurs et fichiers HTTPS sans ouvrir les adresses locales', () => {
  for (const address of [
    'https://www.youtube.com/watch?v=fixture',
    'https://open.spotify.com/track/fixture',
    'https://app.notion.com/p/fixture',
    'https://public-notes.notion.site/fixture',
    'https://suno.com/song/fixture?sh=partage',
    'https://media.example.com/piste.mp3?signature=exemple',
  ]) expect(audioSource(address)?.href).toBe(address);
  for (const address of [
    'http://www.youtube.com/', 'https://localhost/', 'https://serveur.local/piste.mp3',
    'https://0x7f000001/', 'https://[::1]/', 'https://192.168.1.1/', 'https://example.com:8443/',
    'https://user:password@example.com/', 'file:///tmp/piste.mp3', 'javascript:alert(1)',
  ]) expect(audioSource(address)).toBeNull();
  expect(isPublicWebHost('foo.localhost.')).toBe(false);
  expect(isPublicWebHost('cdn.suno.ai')).toBe(true);
});

test('Ambiance préserve le volume du lecteur avant le fondu et reprend au réglage de la nouvelle piste', async () => {
  class HTMLMediaElement { volume = 1; paused = true; readyState = 4; }
  const first = new HTMLMediaElement();
  const next = new HTMLMediaElement();
  first.volume = 0.5;
  next.volume = 0.25;
  const listeners = new Map();
  const address = 'https://suno.com/song/fixture';
  const timers = [];
  let time = 0;
  let current = first;
  const advance = (ms) => {
    time += ms;
    for (const tick of timers.splice(0)) tick();
  };
  const renderer = createContext({
    HTMLMediaElement, location: { protocol: 'https:', hostname: 'suno.com', href: address },
    performance: { now: () => time }, setTimeout: (callback) => timers.push(callback),
    document: {
      addEventListener(event, listener) { listeners.set(event, listener); },
      querySelectorAll: () => [current],
    },
  });
  const contents = {
    isDestroyed: () => false,
    getURL: () => address,
    async executeJavaScriptInIsolatedWorld(world, scripts) {
      expect(world).toBe(1001);
      return runInContext(scripts[0].code, renderer);
    },
  };
  const gain = percent => 10 ** (-36 * (100 - percent) / 99 / 20);
  await applyMediaVolume(contents, 100);
  expect(first.volume).toBe(0.5);
  first.paused = false;
  const initialFade = applyMediaVolume(contents, 100, 'out');
  expect(first.volume).toBe(0.5);
  advance(fadeDuration / 2);
  expect(first.volume).toBeCloseTo(0.25);
  advance(fadeDuration / 2);
  await initialFade;
  await applyMediaVolume(contents, 100, 'restore');
  expect(first.volume).toBe(0.5);

  await applyMediaVolume(contents, 1);
  const quiet = first.volume;
  await applyMediaVolume(contents, 2);
  const quietStep = first.volume / quiet;
  await applyMediaVolume(contents, 99);
  const loud = first.volume;
  await applyMediaVolume(contents, 100);
  expect(first.volume / loud).toBeCloseTo(quietStep, 10);
  expect(first.volume).toBe(0.5);

  await applyMediaVolume(contents, 35);
  expect(first.volume).toBeCloseTo(0.5 * gain(35));
  first.volume = 0.8;
  listeners.get('volumechange')({ target: first });
  listeners.get('volumechange')({ target: first });
  expect(first.volume).toBeCloseTo(0.8 * gain(35));
  await applyMediaVolume(contents, 0);
  expect(first.volume).toBe(0);
  listeners.get('play')({ target: next });
  expect(next.volume).toBe(0);
  applyMediaVolume({ ...contents, getURL: () => 'http://127.0.0.1/' }, 80);
  expect(first.volume).toBe(0);

  await applyMediaVolume(contents, 80);
  const fadeOut = applyMediaVolume(contents, 80, 'out');
  advance(fadeDuration / 2);
  expect(first.volume).toBeCloseTo(0.8 * gain(80) / 2);
  await applyMediaVolume(contents, 60);
  expect(first.volume).toBeCloseTo(0.8 * gain(60) / 2);
  advance(fadeDuration / 2);
  await fadeOut;
  expect(first.volume).toBe(0);

  current = next;
  await applyMediaVolume(contents, 60, 'in', 1200);
  advance(1000);
  expect(next.volume).toBe(0);
  next.paused = false;
  listeners.get('playing')({ target: next });
  advance(600);
  expect(next.volume).toBeCloseTo(0.25 * gain(60) / 2);
  advance(600);
  expect(next.volume).toBeCloseTo(0.25 * gain(60));
  await applyMediaVolume({ ...contents, getURL: () => address + '&stale=1' }, 60, 'out');
  expect(next.volume).toBeCloseTo(0.25 * gain(60));
  const slowFade = applyMediaVolume(contents, 60, 'out', 1200);
  advance(600);
  expect(next.volume).toBeCloseTo(0.25 * gain(60) / 2);
  advance(600);
  await slowFade;
  expect(next.volume).toBe(0);
  await applyMediaVolume(contents, 60, 'restore', 0);
  expect(next.volume).toBeCloseTo(0.25 * gain(60));
});

test('les pages de séance et leurs liens internes restent dans Electron', () => {
  const views = [], external = [];
  let dashboardFocuses = 0;
  const workspaceSession = {
    setPermissionCheckHandler(handler) { this.check = handler; },
    setPermissionRequestHandler() {},
  };
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.webContents = Object.assign(new EventEmitter(), {
        getURL: () => this.url,
        setWindowOpenHandler: handler => { this.popup = handler; },
      });
      views.push(this);
    }
    async loadURL(url) { this.url = url; }
    isDestroyed() { return Boolean(this.closed); }
    isMinimized() { return false; }
    focus() { this.focused = true; }
    close() { this.closed = true; this.emit('closed'); }
    setAppDetails(value) { this.appDetails = value; }
  }
  const module = { exports: {} };
  const origin = 'http://127.0.0.1:47831';
  const entry = readFileSync(join(__dirname, '../desktop/workspace-pages.cjs'), 'utf8');
  runInNewContext(entry, {
    module, URL,
    require: () => ({
      BrowserWindow, session: { fromPartition: () => workspaceSession },
      shell: { async openExternal(url) { external.push(url); } },
    }),
  });
  const icon = join(__dirname, '../assets/rpg-chronicle.ico');
  const branding = { appId: 'RPGChronicle.Desktop', icon };
  const popup = module.exports.workspacePages(origin, () => { dashboardFocuses++; }, branding);
  const pages = ['/review?campaign=essai&id=1&index=2', '/transcript-view?campaign=essai&id=1',
    '/transcript-view?campaign=essai&id=1&mode=corrected', '/reports?campaign=essai&id=1', '/memory?campaign=essai'];
  for (const path of pages) popup({ url: origin + path });
  expect(views.map(view => view.url)).toEqual(pages.map(path => origin + path));
  expect(views.every(view => view.options.webPreferences.sandbox)).toBe(true);
  expect(workspaceSession.check(views[2].webContents, 'clipboard-sanitized-write')).toBe(true);
  expect(workspaceSession.check(views[2].webContents, 'clipboard-read')).toBe(false);
  const review = views[0], reports = views[3], memory = views[4];
  review.popup({ url: origin + pages[2] });
  expect(views.at(-1).url).toBe(origin + pages[2]);
  function navigate(view, url) {
    const event = { url, isMainFrame: true, blocked: false, preventDefault() { this.blocked = true; } };
    view.webContents.emit('will-frame-navigate', event);
    return event.blocked;
  }
  expect(navigate(memory, origin + pages[3])).toBe(false);
  expect(navigate(reports, origin + pages[0])).toBe(false);
  expect(navigate(review, origin + '/')).toBe(true);
  expect(dashboardFocuses).toBe(1);
  expect(navigate(reports, 'https://example.test/')).toBe(true);
  reports.popup({ url: 'https://www.notion.so/page' });
  reports.popup({ url: 'https://notion.so.example.test/page' });
  popup({ url: 'https://example.test/review' });
  const discord = 'https://discord.com/channels/10000000000000001/10000000000000002/10000000000000003';
  popup({ url: discord });
  popup({ url: discord.replace('discord.com', 'discord.com.example.test') });
  popup({ url: 'https://discord.com/api/example' });
  expect(external).toEqual(['https://www.notion.so/page', discord]);
  expect(views).toHaveLength(6);
  const setupUrl = origin + '/campaign-setup';
  popup({ url: setupUrl });
  const creation = views.at(-1);
  expect(creation.url).toBe(setupUrl);
  expect(creation.options.icon).toBe(icon);
  expect(creation.appDetails).toEqual({ appId: branding.appId, appIconPath: icon });
  popup({ url: setupUrl });
  expect(creation.focused).toBe(true);
  expect(views).toHaveLength(7);
  popup({ url: setupUrl + '?mode=nilo' });
  const nilo = views.at(-1);
  expect(nilo.url).toBe(setupUrl + '?mode=nilo');
  creation.focused = false;
  expect(navigate(nilo, origin + '/')).toBe(true);
  expect(nilo.closed).toBe(true);
  expect(creation.focused).toBe(true);
  expect(dashboardFocuses).toBe(1);
  expect(navigate(creation, origin + '/')).toBe(true);
  expect(creation.closed).toBe(true);
  expect(dashboardFocuses).toBe(2);
  popup({ url: setupUrl });
  expect(views.at(-1)).not.toBe(creation);
});
