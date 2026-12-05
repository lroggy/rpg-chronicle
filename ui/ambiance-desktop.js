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
    if (request === navigation) error.textContent = 'Impossible d’ouvrir cette page. Vérifie son adresse HTTPS.';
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

function installMusicLibrary() {
  const element = (id) => document.getElementById(id);
  const tree = element('musicTree');
  const message = element('musicStatus');
  const reload = element('musicReload');
  const edit = element('musicEdit');
  const tools = element('musicTools');
  const form = element('musicForm');
  const labelInput = element('musicLabel');
  const urlInput = element('musicUrl');
  const expanded = new WeakMap();
  let library = null;
  let editing = false;
  let saving = false;
  let selected = null;
  let selectedControl = null;
  let formAction = null;
  let latest = 0;

  const endpoint = (campaign) => '/ambiance/library?campaign=' + encodeURIComponent(campaign);
  const childrenAt = (nodes, path) => path.reduce((siblings, index) => siblings[index].children, nodes);
  const nodeAt = (nodes, path) => childrenAt(nodes, path.slice(0, -1))[path.at(-1)];

  function controls() {
    const node = selected && nodeAt(library.nodes, selected);
    tools.hidden = !editing;
    edit.textContent = editing ? 'Terminer' : 'Modifier';
    edit.disabled = saving || !library;
    reload.disabled = saving || !panel.dataset.campaign;
    element('musicPosition').textContent = node ? node.label : 'Racine de la bibliothèque';
    element('musicRename').hidden = element('musicRemove').hidden = !node;
    for (const button of tools.querySelectorAll('button')) button.disabled = saving;
    for (const field of form.elements) field.disabled = saving;
  }

  function choose(path, control) {
    if (saving) return;
    selectedControl?.removeAttribute('aria-current');
    selected = path;
    selectedControl = control;
    selectedControl?.setAttribute('aria-current', 'true');
    form.hidden = true;
    formAction = null;
    controls();
  }

  function draw() {
    const scroll = tree.scrollTop;
    selectedControl = null;
    function list(nodes, parent = []) {
      const ul = document.createElement('ul');
      nodes.forEach((node, index) => {
        const path = [...parent, index];
        const item = document.createElement('li');
        const folder = 'children' in node;
        const caption = document.createElement(folder ? 'summary' : 'button');
        caption.textContent = node.label;
        if (!folder) caption.type = 'button';
        caption.onclick = () => {
          if (editing) choose(path, caption);
          else if (!folder) void navigate(node.url);
        };
        if (editing && selected?.join('.') === path.join('.')) {
          caption.setAttribute('aria-current', 'true');
          selectedControl = caption;
        }
        if (folder) {
          const directory = document.createElement('details');
          directory.open = expanded.get(node) ?? (parent.length === 0 && nodes.length === 1);
          directory.ontoggle = () => expanded.set(node, directory.open);
          directory.append(caption, list(node.children, path));
          item.append(directory);
        } else item.append(caption);
        ul.append(item);
      });
      return ul;
    }
    tree.replaceChildren();
    if (library?.nodes.length) tree.append(list(library.nodes));
    tree.scrollTop = scroll;
    controls();
  }

  async function load() {
    const request = ++latest;
    const campaign = panel.dataset.campaign;
    library = null;
    selected = null;
    formAction = null;
    form.hidden = true;
    editing = saving = false;
    draw();
    message.textContent = campaign ? 'Chargement des musiques…' : 'Choisis une campagne pour afficher ses musiques.';
    if (!campaign) return;
    try {
      const response = await fetch(endpoint(campaign), { signal: AbortSignal.timeout(5000) });
      const result = await response.json();
      if (request !== latest) return;
      if (!response.ok) throw new Error(result.error);
      library = { nodes: result.nodes ?? [], revision: result.revision };
      message.textContent = library.nodes.length ? '' : 'Aucune musique configurée pour cette campagne.';
      draw();
    } catch (problem) {
      if (request === latest) message.textContent = problem.message || 'Impossible de charger les musiques.';
    }
  }

  async function save(change, next, reveal = []) {
    const request = latest;
    const campaign = panel.dataset.campaign;
    const snapshot = structuredClone(library.nodes);
    change(snapshot);
    saving = true;
    message.textContent = 'Enregistrement des musiques…';
    controls();
    try {
      const response = await fetch(endpoint(campaign), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes: snapshot, revision: library.revision }),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (request !== latest || campaign !== panel.dataset.campaign) return;
      if (!response.ok) throw new Error(result.error);
      change(library.nodes);
      library.revision = result.revision;
      if (reveal.length) expanded.set(nodeAt(library.nodes, reveal), true);
      selected = next;
      form.hidden = true;
      formAction = null;
      message.textContent = 'Musiques enregistrées.';
      draw();
    } catch (problem) {
      if (request === latest) message.textContent = problem.message || 'Impossible d’enregistrer les musiques.';
    } finally {
      if (request === latest) { saving = false; controls(); }
    }
  }

  function openForm(folder, existing = null) {
    if (saving) return;
    const node = existing && nodeAt(library.nodes, existing);
    formAction = { folder, existing };
    form.hidden = false;
    labelInput.value = node?.label ?? '';
    urlInput.value = node?.url ?? '';
    element('musicUrlLabel').hidden = urlInput.hidden = folder;
    urlInput.required = !folder;
    labelInput.focus();
  }

  edit.onclick = () => {
    editing = !editing;
    if (!editing) {
      form.hidden = true;
      formAction = selected = null;
    }
    draw();
  };
  element('musicRoot').onclick = () => choose(null, null);
  element('musicAddFolder').onclick = () => openForm(true);
  element('musicAddTrack').onclick = () => openForm(false);
  element('musicRename').onclick = () => {
    if (selected) openForm('children' in nodeAt(library.nodes, selected), selected);
  };
  element('musicRemove').onclick = () => {
    if (saving || !selected) return;
    const path = selected;
    const node = nodeAt(library.nodes, path);
    const scope = node.children?.length ? ' et tout son contenu' : '';
    if (!window.confirm('Supprimer « ' + node.label + ' »' + scope + ' ?')) return;
    const parent = path.slice(0, -1);
    void save(nodes => childrenAt(nodes, parent).splice(path.at(-1), 1), parent.length ? parent : null);
  };
  element('musicCancel').onclick = () => { form.hidden = true; formAction = null; };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (saving || !formAction) return;
    const { folder, existing } = formAction;
    const label = labelInput.value.trim();
    if (!label) { message.textContent = 'Saisis un nom.'; labelInput.focus(); return; }
    const values = folder ? { label } : { label, url: urlInput.value.trim() };
    if (existing) {
      void save(nodes => Object.assign(nodeAt(nodes, existing), values), existing);
      return;
    }
    const selectedNode = selected && nodeAt(library.nodes, selected);
    const parent = !selected ? [] : 'children' in selectedNode ? selected : selected.slice(0, -1);
    const entry = folder ? { label, children: [] } : values;
    const index = childrenAt(library.nodes, parent).length;
    void save(nodes => childrenAt(nodes, parent).push(entry), [...parent, index], parent);
  };
  reload.onclick = load;
  new MutationObserver(load).observe(panel, { attributes: true, attributeFilter: ['data-campaign'] });
  void load();
}

function bindAmbianceSlider(id, storageKey, apply) {
  const slider = document.getElementById(id);
  const output = document.getElementById(id + 'Value');
  const update = () => {
    output.textContent = slider.value + ' %';
    apply(Number(slider.value));
  };
  const stored = window.localStorage.getItem(storageKey);
  if (stored !== null) { slider.value = stored; update(); }
  slider.oninput = () => { update(); window.localStorage.setItem(storageKey, slider.value); };
}

if (desktop) {
  document.getElementById('ambianceControls').hidden = false;
  bindAmbianceSlider('ambianceVolume', 'rpg.ambiance.volume', desktop.setVolume);
  bindAmbianceSlider('ambianceFade', 'rpg.ambiance.fade', desktop.setFade);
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
