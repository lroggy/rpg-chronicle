function setMediaVolume(value) {
  if (location.protocol !== 'https:' || !(location.hostname === 'youtube.com' || location.hostname.endsWith('.youtube.com'))) return;
  const state = globalThis.ambianceMediaVolume ??= { value: null };
  if (state.value === null) {
    const apply = ({ target }) => {
      if (target instanceof HTMLMediaElement) target.volume = state.value;
    };
    document.addEventListener('loadedmetadata', apply, true);
    document.addEventListener('play', apply, true);
  }
  state.value = value;
  for (const media of document.querySelectorAll('audio, video')) media.volume = value;
}

function applyMediaVolume(contents, percent) {
  if (contents.isDestroyed() || percent === null) return;
  const url = URL.parse(contents.getURL());
  if (url?.protocol !== 'https:' || !(url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com'))) return;
  void contents.executeJavaScriptInIsolatedWorld(1001, [{
    code: `(${setMediaVolume})(${percent / 100})`,
  }]).catch(() => {});
}

module.exports = { applyMediaVolume };
