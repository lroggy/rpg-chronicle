const desktop = window.ambianceDesktop;
const address = document.getElementById('desktopAddress');
const error = document.getElementById('desktopError');
const panel = document.getElementById('ambiance');
const viewport = document.getElementById('ambianceViewport');
let navigation = 0;

async function navigate(url) {
  const request = ++navigation;
  error.textContent = '';
  try { await desktop.navigate(url); }
  catch {
    if (request === navigation) error.textContent = 'Impossible d’ouvrir cette page. Essaie une adresse YouTube en HTTPS.';
  }
}

document.getElementById('desktopNavigate').onsubmit = (event) => {
  event.preventDefault();
  if (desktop) void navigate(address.value.trim());
};
document.getElementById('desktopHome').onclick = () => {
  if (desktop) void navigate('https://www.youtube.com/');
};
desktop?.onAddress(url => { address.value = url; });

function musicList(nodes, openRoot = false) {
  const list = document.createElement('ul');
  for (const node of nodes) {
    const item = document.createElement('li');
    if ('children' in node) {
      const directory = document.createElement('details');
      directory.open = openRoot && nodes.length === 1;
      const label = document.createElement('summary');
      label.textContent = node.label;
      directory.append(label, musicList(node.children));
      item.append(directory);
    } else {
      const track = document.createElement('button');
      track.type = 'button';
      track.textContent = node.label;
      track.onclick = () => void navigate(node.url);
      item.append(track);
    }
    list.append(item);
  }
  return list;
}

function installMusicLibrary() {
  const tree = document.getElementById('musicTree');
  const message = document.getElementById('musicStatus');
  const reload = document.getElementById('musicReload');
  let latest = 0;
  async function load() {
    const request = ++latest;
    const campaign = panel.dataset.campaign;
    tree.replaceChildren();
    reload.disabled = !campaign;
    message.textContent = campaign ? 'Chargement des musiques…' : 'Choisis une campagne pour afficher ses musiques.';
    if (!campaign) return;
    try {
      const response = await fetch('/ambiance/library?campaign=' + encodeURIComponent(campaign), { signal: AbortSignal.timeout(5000) });
      if (request !== latest) return;
      const result = await response.json();
      if (request !== latest) return;
      if (!response.ok) throw new Error(result.error);
      message.textContent = result.nodes?.length ? '' : 'Aucune musique configurée pour cette campagne.';
      if (result.nodes?.length) tree.replaceChildren(musicList(result.nodes, true));
    } catch (problem) {
      if (request === latest) message.textContent = problem.message || 'Impossible de charger les musiques.';
    }
  }
  reload.onclick = load;
  new MutationObserver(load).observe(panel, { attributes: true, attributeFilter: ['data-campaign'] });
  void load();
}

if (desktop) {
  document.getElementById('ambianceControls').hidden = false;
  installMusicLibrary();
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
