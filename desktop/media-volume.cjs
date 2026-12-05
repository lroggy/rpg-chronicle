const fadeDuration = 600;

function setMediaVolume(value, action, duration, target) {
  if (location.protocol !== 'https:' || !(location.hostname === 'youtube.com' || location.hostname.endsWith('.youtube.com'))) return;
  if (target && location.href !== target) return;
  const state = globalThis.ambianceMediaVolume ??= {
    master: null, level: 1, incoming: false, change: 0, original: new WeakMap(),
  };
  const media = () => [...document.querySelectorAll('audio, video')];
  const isPlaying = (element) => !element.paused && !element.ended && element.readyState >= 2;
  const apply = (element) => {
    if (state.master === null && state.level === 1 && !state.original.has(element)) return;
    if (!state.original.has(element)) state.original.set(element, element.volume);
    element.volume = (state.master ?? state.original.get(element)) * state.level;
    if (state.level === 1) state.original.delete(element);
  };
  function fade(to) {
    const change = ++state.change;
    const start = performance.now();
    const from = state.level;
    return new Promise(resolve => {
      function step() {
        if (state.change !== change) { resolve(); return; }
        const progress = Math.min(1, (performance.now() - start) / duration);
        const blend = progress * progress * (3 - 2 * progress);
        state.level = from + (to - from) * blend;
        media().forEach(apply);
        if (progress === 1) resolve();
        else setTimeout(step, 16);
      }
      step();
    });
  }
  function startIncoming() {
    if (!state.incoming) return;
    state.incoming = false;
    void fade(1);
  }
  if (!state.installed) {
    state.installed = true;
    for (const event of ['loadedmetadata', 'play', 'playing']) {
      document.addEventListener(event, ({ target }) => {
        if (!(target instanceof HTMLMediaElement)) return;
        apply(target);
        if (event === 'playing') startIncoming();
      }, true);
    }
  }
  state.master = value;
  if (action === 'out') {
    state.incoming = false;
    if (state.level > 0 && state.master !== 0 && media().some(isPlaying)) return fade(0);
    state.change++;
    state.level = 0;
  } else if (action === 'in') {
    state.change++;
    state.level = 0;
    state.incoming = true;
    if (media().some(isPlaying)) startIncoming();
  } else if (action === 'restore') {
    state.change++;
    state.incoming = false;
    state.level = 1;
  }
  media().forEach(apply);
}

async function applyMediaVolume(contents, percent, action = 'volume') {
  if (contents.isDestroyed() || (percent === null && action === 'volume')) return;
  const url = URL.parse(contents.getURL());
  if (url?.protocol !== 'https:' || !(url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com'))) return;
  const value = percent === null ? null : percent / 100;
  const target = action === 'out' || action === 'in' ? url.href : null;
  await contents.executeJavaScriptInIsolatedWorld(1001, [{
    code: `(${setMediaVolume})(${JSON.stringify(value)}, ${JSON.stringify(action)}, ${fadeDuration}, ${JSON.stringify(target)})`,
  }]).catch(() => {});
}

module.exports = { applyMediaVolume, fadeDuration };
