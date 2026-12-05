const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { URL } = require('node:url');
const { runInNewContext } = require('node:vm');
const { expect, test } = require('@jest/globals');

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
  const popup = module.exports.workspacePages(origin, () => { dashboardFocuses++; });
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
  expect(external).toEqual(['https://www.notion.so/page']);
  expect(views).toHaveLength(6);
});
