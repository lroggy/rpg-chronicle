const { audioSource } = require('./audio-source.cjs');

function youtubeVideo(url) {
  const host = url.hostname.replace(/^(www|m)\./, '');
  if (host === 'youtu.be') return url.pathname.slice(1);
  if (host !== 'youtube.com') return null;
  if (url.pathname === '/watch') return url.searchParams.get('v');
  return /^\/shorts\/([^/]+)$/.exec(url.pathname)?.[1] ?? null;
}

async function readMediaDuration(contents, entry) {
  const expected = audioSource(entry);
  if (!expected || contents.isDestroyed() || contents.isLoadingMainFrame()) return null;
  const address = contents.getURL();
  const current = audioSource(address);
  if (!current) return null;
  const video = youtubeVideo(expected);
  if (video ? !/^[\w-]{11}$/.test(video) || youtubeVideo(current) !== video : current.href !== expected.href) return null;
  if (!video && /^(?:(?:www|m)\.)?(?:youtube\.com|youtu\.be)$/.test(current.hostname)) return null;

  const code = `(() => {
    if (location.href !== ${JSON.stringify(address)}) return null;
    const finite = value => Number.isFinite(value) && value > 0;
    const video = ${JSON.stringify(video)};
    if (video) {
      const canonical = document.querySelector('link[rel="canonical"]');
      if (!canonical) return null;
      const url = new URL(canonical.href);
      if (url.searchParams.get('v') !== video && url.pathname !== '/shorts/' + video) return null;
      const iso = document.querySelector('meta[itemprop="duration"]')?.content;
      const match = /^PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+(?:\\.\\d+)?)S)?$/.exec(iso || '');
      if (match) {
        const [, hours = 0, minutes = 0, seconds = 0] = match;
        const duration = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
        if (finite(duration)) return duration;
      }
      const player = document.getElementById('movie_player');
      const media = player?.querySelector('video.html5-main-video');
      if (!player || player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')) return null;
      return media?.duration ?? null;
    }
    const elements = [...document.querySelectorAll('audio,video')];
    return elements.length === 1 ? elements[0].duration : null;
  })()`;
  try {
    const seconds = await contents.executeJavaScriptInIsolatedWorld(1002, [{ code }]);
    if (!contents.isDestroyed() && contents.getURL() === address && Number.isFinite(seconds) && seconds > 0) {
      return Math.max(1, Math.round(seconds));
    }
  } catch {
    // The frame can disappear while navigating.
  }
  return null;
}

module.exports = { readMediaDuration };
