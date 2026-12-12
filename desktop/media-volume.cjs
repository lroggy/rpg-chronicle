const { audioSource } = require('./audio-source.cjs');

const fadeDuration = 2000;
const volumeRangeDb = 36;

function ambianceGain(percent) {
  if (percent === null) return 1;
  if (percent === 0) return 0;
  const decibels = -volumeRangeDb * (100 - percent) / 99;
  return 10 ** (decibels / 20);
}

function setMediaVolume(value, action, duration, target) {
  if (location.protocol !== 'https:') return;
  if (target && location.href !== target) return;
  const state = globalThis.ambianceMediaVolume ??= {
    master: 1, level: 1, incomingDuration: null, change: 0, volumes: new WeakMap(),
  };
  const media = () => [...document.querySelectorAll('audio, video')];
  const isPlaying = (element) => !element.paused && !element.ended && element.readyState >= 2;
  const apply = (element) => {
    let volume = state.volumes.get(element);
    if (!volume) {
      volume = { player: element.volume, applied: element.volume };
      state.volumes.set(element, volume);
    } else if (element.volume !== volume.applied) {
      // The page changed its own volume since the last gain adjustment.
      volume.player = element.volume;
    }
    volume.applied = volume.player * state.master * state.level;
    if (element.volume !== volume.applied) element.volume = volume.applied;
  };
  function fade(to, duration) {
    const change = ++state.change;
    const start = performance.now();
    const from = state.level;
    return new Promise(resolve => {
      function step() {
        if (state.change !== change) { resolve(); return; }
        const progress = duration === 0 ? 1 : Math.min(1, (performance.now() - start) / duration);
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
    const duration = state.incomingDuration;
    if (duration === null) return;
    state.incomingDuration = null;
    void fade(1, duration);
  }
  if (!state.installed) {
    state.installed = true;
    for (const event of ['loadedmetadata', 'play', 'playing', 'volumechange']) {
      document.addEventListener(event, ({ target }) => {
        if (!(target instanceof HTMLMediaElement)) return;
        apply(target);
        if (event === 'playing') startIncoming();
      }, true);
    }
  }
  state.master = value;
  if (action === 'out') {
    state.incomingDuration = null;
    if (state.level > 0 && state.master !== 0 && media().some(isPlaying)) return fade(0, duration);
    state.change++;
    state.level = 0;
  } else if (action === 'in') {
    state.change++;
    state.level = 0;
    state.incomingDuration = duration;
    if (media().some(isPlaying)) startIncoming();
  } else if (action === 'restore') {
    state.change++;
    state.incomingDuration = null;
    state.level = 1;
  }
  media().forEach(apply);
}

async function applyMediaVolume(contents, percent, action = 'volume', duration = fadeDuration) {
  if (contents.isDestroyed() || (percent === null && action === 'volume')) return;
  const url = audioSource(contents.getURL());
  if (!url) return;
  const value = ambianceGain(percent);
  await contents.executeJavaScriptInIsolatedWorld(1001, [{
    code: `(${setMediaVolume})(${JSON.stringify(value)}, ${JSON.stringify(action)}, ${duration}, ${JSON.stringify(url.href)})`,
  }]).catch(() => {});
}

module.exports = { applyMediaVolume, fadeDuration };
