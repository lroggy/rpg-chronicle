const desktop = window.ambianceDesktop;
const address = document.getElementById('desktopAddress');
const error = document.getElementById('desktopError');
const panel = document.getElementById('ambiance');
const viewport = document.getElementById('ambianceViewport');

async function navigate(url) {
  error.textContent = '';
  try { await desktop.navigate(url); }
  catch { error.textContent = 'Impossible d’ouvrir cette page. Essaie une adresse YouTube en HTTPS.'; }
}

document.getElementById('desktopNavigate').onsubmit = (event) => {
  event.preventDefault();
  if (desktop) void navigate(address.value.trim());
};
document.getElementById('desktopHome').onclick = () => {
  if (desktop) void navigate('https://www.youtube.com/');
};
desktop?.onAddress(url => { address.value = url; });

if (desktop) {
  document.getElementById('ambianceControls').hidden = false;
  let pending = false;
  function reposition() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(() => {
      pending = false;
      if (!panel.open) { desktop.position(null); return; }
      const { x, y, width, height } = viewport.getBoundingClientRect();
      desktop.position({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) });
    });
  }
  const observer = new ResizeObserver(reposition);
  for (const section of document.querySelectorAll('.studio-grid > *')) observer.observe(section);
  observer.observe(viewport);
  window.addEventListener('scroll', reposition, { passive: true });
  window.addEventListener('resize', reposition);
  panel.addEventListener('toggle', reposition);
  reposition();
} else {
  document.getElementById('ambianceBrowserFallback').hidden = false;
  const launch = document.getElementById('openDesktop');
  launch.onclick = async () => {
    const feedback = document.getElementById('desktopLaunchStatus');
    launch.disabled = true;
    try {
      const response = await fetch('/desktop/open', { method: 'POST' });
      if (!response.ok) throw new Error((await response.json()).error);
      feedback.textContent = 'Ouverture de la régie de bureau…';
    } catch (problem) { feedback.textContent = problem.message || 'Impossible d’ouvrir la régie de bureau.'; }
    finally { launch.disabled = false; }
  };
}
