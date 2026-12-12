const desktop = window.ambianceDesktop;
const address = document.getElementById('desktopAddress');
const error = document.getElementById('desktopError');
const panel = document.getElementById('ambiance');
const viewport = document.getElementById('ambianceViewport');
let navigation = 0;

async function navigate(url) {
  const request = ++navigation;
  error.textContent = '';
  try {
    await desktop.navigate(url);
    return request;
  }
  catch (problem) {
    if (request === navigation) error.textContent = problem.message?.includes('diffusion Discord ne répond pas')
      ? 'La diffusion Discord ne répond pas au fondu. Réessaie ou relance la diffusion.'
      : 'Impossible d’ouvrir cette page. Vérifie son adresse HTTPS.';
  }
}

function formatMusicDuration(seconds) {
  const minutes = Math.round(seconds / 60);
  if (!minutes) return '< 1 min';
  if (minutes < 60) return minutes + ' min';
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0');
}

document.getElementById('desktopNavigate').onsubmit = (event) => {
  event.preventDefault();
  if (desktop) void navigate(address.value.trim());
};
document.getElementById('desktopHome').onclick = () => {
  if (desktop) void navigate('https://www.youtube.com/');
};
desktop?.onAddress(url => { address.value = url; });

function musicChildren(nodes, path) {
  return path.reduce((siblings, index) => siblings[index].children, nodes);
}

function musicItem(nodes, path) {
  return musicChildren(nodes, path.slice(0, -1))[path.at(-1)];
}

function musicMovePlan(nodes, from, to, position) {
  if (to && from.every((index, depth) => to[depth] === index)) return null;
  const source = musicChildren(nodes, from.slice(0, -1));
  const index = from.at(-1);
  const item = source[index];
  const parent = position === 'inside' ? to ?? [] : to.slice(0, -1);
  const destination = musicChildren(nodes, parent);
  const before = position === 'inside' ? destination.length : to.at(-1) + Number(position === 'after');
  const insertion = source === destination && index < before ? before - 1 : before;
  if (source === destination && index === insertion) return null;
  return () => {
    source.splice(index, 1);
    destination.splice(insertion, 0, item);
  };
}

function installMusicLibrary() {
  const element = (id) => document.getElementById(id);
  const tree = element('musicTree');
  const message = element('musicStatus');
  const reload = element('musicReload');
  const add = element('musicAdd');
  const filter = element('musicFilter');
  const undoButton = element('musicUndo');
  const rootDrop = element('musicRootDrop');
  const rootMenu = element('musicRootMenu');
  const formHome = element('musicFormHome');
  const form = element('musicForm');
  const labelInput = element('musicLabel');
  const urlInput = element('musicUrl');
  const expanded = new WeakMap();
  const grips = new Map();
  let library = null;
  let saving = false;
  let formAction = null;
  let menu = null;
  let drag = null;
  let drop = null;
  let hoverTimer;
  let undo = null;
  let latest = 0;

  const endpoint = campaign => '/ambiance/library?campaign=' + encodeURIComponent(campaign);
  const searchable = value => value.trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');
  const isFiltering = () => Boolean(searchable(filter.value));

  function controls() {
    add.disabled = saving || !library;
    filter.disabled = !library || saving;
    reload.disabled = saving || !panel.dataset.campaign;
    undoButton.hidden = !undo;
    undoButton.disabled = saving;
    for (const field of form.elements) field.disabled = saving;
    for (const button of tree.querySelectorAll('.music-icon')) button.disabled = saving;
  }

  function button(label, action, icon) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = icon ?? label;
    if (icon) {
      control.className = 'music-icon';
      control.setAttribute('aria-label', label);
      control.title = label;
    }
    control.onclick = action;
    return control;
  }

  function closeMenu(restore = false) {
    if (!menu) return;
    menu.content.hidden = true;
    menu.trigger.setAttribute('aria-expanded', 'false');
    if (restore) menu.trigger.focus();
    menu = null;
  }

  function toggleMenu(trigger, content, choices) {
    if (saving) return;
    const wasOpen = menu?.trigger === trigger;
    closeMenu();
    if (wasOpen) return;
    content.replaceChildren(...choices);
    content.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    menu = { trigger, content };
    choices[0].focus();
  }

  function addChoices(trigger, content, parent, item) {
    toggleMenu(trigger, content, [
      button('Ajouter une piste', () => openForm({ folder: false, parent, item, trigger })),
      button('Créer un sous-dossier', () => openForm({ folder: true, parent, item, trigger })),
    ]);
  }

  function closeForm(restore = false) {
    if (restore) formAction?.trigger.focus();
    formAction = null;
    form.hidden = true;
    formHome.append(form);
  }

  function openForm(action) {
    if (saving) return;
    closeMenu();
    const node = action.existing && musicItem(library.nodes, action.existing);
    formAction = action;
    labelInput.value = node?.label ?? '';
    urlInput.value = node?.url ?? '';
    element('musicUrlLabel').hidden = urlInput.hidden = action.folder;
    urlInput.required = !action.folder;
    if (action.item) action.item.insertBefore(form, action.item.querySelector(':scope > ul'));
    else formHome.append(form);
    form.hidden = false;
    labelInput.focus();
  }

  function sameLibrary(request, campaign) {
    return request === latest && campaign === panel.dataset.campaign;
  }

  async function openTrack(node) {
    const request = latest;
    const campaign = panel.dataset.campaign;
    const tab = await navigate(node.url);
    const canProbe = () => sameLibrary(request, campaign) && tab === navigation && !saving && !drag && !formAction && !menu;
    if (node.durationSeconds || !desktop.duration) return;
    let seconds;
    try {
      for (let attempt = 0; attempt < 20 && canProbe(); attempt++) {
        seconds = await desktop.duration(node.url);
        if (seconds) break;
        await new Promise(resolve => window.setTimeout(resolve, 500));
      }
    } catch { return; }
    if (!seconds || !canProbe()) return;

    saving = true;
    controls();
    try {
      const response = await fetch(endpoint(campaign), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: node.url, durationSeconds: seconds, revision: library.revision }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return;
      const result = await response.json();
      if (!sameLibrary(request, campaign)) return;
      function update(nodes) {
        for (const entry of nodes) {
          if (entry.children) update(entry.children);
          else if (entry.url === node.url) entry.durationSeconds ??= seconds;
        }
      }
      update(library.nodes);
      if (undo) update(undo);
      library.revision = result.revision;
      draw();
    } catch {
      // An unavailable duration must not interrupt playback.
    } finally {
      if (sameLibrary(request, campaign)) { saving = false; controls(); }
    }
  }

  function clearDrop() {
    window.clearTimeout(hoverTimer);
    if (drop) delete drop.row.dataset.drop;
    drop = null;
  }

  function bindDrop(row, path, inside, expand) {
    row.ondragover = event => {
      if (!drag || saving) return;
      const fraction = (event.clientY - row.getBoundingClientRect().top) / row.offsetHeight;
      const position = !path || (inside && fraction >= .25 && fraction <= .75) ? 'inside' : fraction < .5 ? 'before' : 'after';
      if (!musicMovePlan(library.nodes, drag, path, position)) {
        clearDrop();
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (drop?.row === row && drop.position === position) return;
      clearDrop();
      drop = { row, position };
      row.dataset.drop = position;
      if (position === 'inside' && expand) hoverTimer = window.setTimeout(expand, 550);
    };
    row.ondragleave = event => {
      if (drop?.row === row && !row.contains(event.relatedTarget)) clearDrop();
    };
    row.ondrop = event => {
      if (drop?.row !== row || !drag) return;
      event.preventDefault();
      const from = drag;
      const { position } = drop;
      drag = null;
      clearDrop();
      move(from, path, position);
    };
  }

  function move(from, to, position) {
    if (saving || !musicMovePlan(library.nodes, from, to, position)) return;
    const node = musicItem(library.nodes, from);
    const target = to && musicItem(library.nodes, to);
    closeForm();
    closeMenu();
    void save(nodes => musicMovePlan(nodes, from, to, position)(), {
      moved: true, focus: node, reveal: position === 'inside' ? target : null,
    });
  }

  function keyboardMove(event, path, siblings) {
    if (!event.altKey || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    if (saving || isFiltering()) return;
    const index = path.at(-1);
    const parent = path.slice(0, -1);
    const previous = [...parent, index - 1];
    let target, position;
    if (event.key === 'ArrowUp' && index > 0) { target = previous; position = 'before'; }
    if (event.key === 'ArrowDown' && index + 1 < siblings.length) { target = [...parent, index + 1]; position = 'after'; }
    if (event.key === 'ArrowRight' && siblings[index - 1]?.children) { target = previous; position = 'inside'; }
    if (event.key === 'ArrowLeft' && parent.length) { target = parent; position = 'after'; }
    if (!target) return;
    move(path, target, position);
  }

  function draw() {
    const scroll = tree.scrollTop;
    const query = searchable(filter.value);
    grips.clear();
    closeMenu();
    function list(nodes, parent = [], matchingParent = false) {
      const ul = document.createElement('ul');
      nodes.forEach((node, index) => {
        const path = [...parent, index];
        const matches = matchingParent || !query || searchable(node.label).includes(query);
        const children = node.children && list(node.children, path, matches);
        if (!matches && !children?.childElementCount) return;

        const item = document.createElement('li');
        const row = document.createElement('div');
        row.className = 'music-row';
        const title = document.createElement('span');
        title.textContent = node.label;
        const caption = button('', () => children ? toggle(children.hidden) : void openTrack(node));
        caption.className = 'music-caption';
        function toggle(open) {
          children.hidden = !open;
          caption.setAttribute('aria-expanded', String(open));
          arrow.textContent = open ? '▾' : '▸';
          if (!query) expanded.set(node, open);
        }
        const arrow = children && document.createElement('span');
        if (arrow) {
          arrow.setAttribute('aria-hidden', 'true');
          caption.append(arrow);
          toggle(Boolean(query) || (expanded.get(node) ?? (parent.length === 0 && nodes.length === 1)));
        }
        caption.append(title);
        if (node.durationSeconds) {
          const duration = document.createElement('span');
          duration.className = 'music-duration';
          duration.textContent = formatMusicDuration(node.durationSeconds);
          caption.append(duration);
        }

        const grip = button('Réorganiser « ' + node.label + ' »', null, '⠿');
        grip.classList.add('music-grip');
        grip.title = 'Glisser pour déplacer · Alt + flèches au clavier';
        grip.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight');
        grip.draggable = !query;
        grip.hidden = Boolean(query);
        grip.ondragstart = event => {
          if (saving || formAction || query) { event.preventDefault(); return; }
          closeMenu();
          drag = path;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', '');
        };
        grip.ondragend = () => { drag = null; clearDrop(); };
        grip.onkeydown = event => keyboardMove(event, path, nodes);
        grips.set(node, grip);

        const inlineMenu = document.createElement('div');
        inlineMenu.className = 'music-menu';
        inlineMenu.hidden = true;
        const edit = trigger => openForm({ folder: Boolean(children), existing: path, item, trigger });
        const more = button('Actions pour « ' + node.label + ' »', () => {
          const remove = button('Supprimer', () => removeItem(node, path));
          remove.className = 'danger';
          toggleMenu(more, inlineMenu, children ? [button('Renommer', () => edit(more)), remove] : [remove]);
        }, '⋯');
        more.setAttribute('aria-expanded', 'false');
        const action = children
          ? button('Ajouter dans « ' + node.label + ' »', () => addChoices(action, inlineMenu, path, item), '+')
          : button('Modifier « ' + node.label + ' »', () => edit(action), '✎');
        if (children) action.setAttribute('aria-expanded', 'false');
        row.append(grip, caption, action, more);
        bindDrop(row, path, Boolean(children), children && (() => toggle(true)));
        item.append(row, inlineMenu);
        if (children) item.append(children);
        ul.append(item);
      });
      return ul;
    }
    tree.replaceChildren();
    if (library?.nodes.length) {
      const content = list(library.nodes);
      if (content.childElementCount) tree.append(content);
      else {
        const empty = document.createElement('p');
        empty.textContent = 'Aucun résultat.';
        tree.append(empty);
      }
    }
    tree.scrollTop = scroll;
    controls();
  }

  async function load() {
    const request = ++latest;
    const campaign = panel.dataset.campaign;
    closeForm();
    closeMenu();
    clearDrop();
    drag = undo = library = null;
    filter.value = '';
    saving = false;
    draw();
    message.textContent = campaign ? 'Chargement des musiques…' : 'Choisis une campagne pour afficher ses musiques.';
    if (!campaign) return;
    try {
      const response = await fetch(endpoint(campaign), { signal: AbortSignal.timeout(5000) });
      const result = await response.json();
      if (!sameLibrary(request, campaign)) return;
      if (!response.ok) throw new Error(result.error);
      library = { nodes: result.nodes ?? [], revision: result.revision };
      message.textContent = library.nodes.length ? '' : 'Aucune musique configurée pour cette campagne.';
      draw();
    } catch (problem) {
      if (sameLibrary(request, campaign)) message.textContent = problem.message || 'Impossible de charger les musiques.';
    }
  }

  async function save(change, { moved = false, focus, reveal, undoing = false } = {}) {
    const request = latest;
    const campaign = panel.dataset.campaign;
    const before = moved ? structuredClone(library.nodes) : null;
    const snapshot = structuredClone(library.nodes);
    change(snapshot);
    saving = true;
    controls();
    message.textContent = 'Enregistrement des musiques…';
    try {
      const response = await fetch(endpoint(campaign), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes: snapshot, revision: library.revision }),
        signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (!sameLibrary(request, campaign)) return;
      if (!response.ok) throw new Error(result.error);
      change(library.nodes);
      library.revision = result.revision;
      undo = before;
      if (reveal) expanded.set(reveal, true);
      closeForm();
      message.textContent = moved ? 'Déplacement enregistré.' : undoing ? 'Déplacement annulé.' : 'Musiques enregistrées.';
      draw();
    } catch (problem) {
      if (sameLibrary(request, campaign)) message.textContent = problem.message || 'Impossible d’enregistrer les musiques.';
    } finally {
      if (sameLibrary(request, campaign)) {
        saving = false;
        controls();
        grips.get(focus)?.focus({ preventScroll: true });
        if (undoing && !undo) add.focus();
      }
    }
  }

  function removeItem(node, path) {
    if (saving) return;
    closeMenu(true);
    function count(item) {
      return item.children ? item.children.reduce((sum, child) => sum + count(child), 0) : 1;
    }
    const tracks = node.children ? count(node) : 0;
    const scope = node.children ? ' et tout son contenu (' + tracks + (tracks === 1 ? ' piste)' : ' pistes)') : '';
    if (!window.confirm('Supprimer « ' + node.label + ' »' + scope + ' ?')) return;
    closeForm();
    void save(nodes => musicChildren(nodes, path.slice(0, -1)).splice(path.at(-1), 1));
  }

  form.onsubmit = event => {
    event.preventDefault();
    if (saving || !formAction) return;
    const { folder, existing, parent } = formAction;
    const label = labelInput.value.trim();
    if (!label) { message.textContent = 'Saisis un nom.'; labelInput.focus(); return; }
    const url = urlInput.value.trim();
    const values = folder ? { label } : { label, url: window.URL.parse(url)?.href ?? url };
    if (existing) {
      void save(nodes => {
        const node = musicItem(nodes, existing);
        if (!folder && values.url !== node.url) delete node.durationSeconds;
        Object.assign(node, values);
      }, { focus: musicItem(library.nodes, existing) });
      return;
    }
    const entry = folder ? { label, children: [] } : values;
    void save(nodes => musicChildren(nodes, parent).push(entry), {
      focus: entry, reveal: parent.length ? musicItem(library.nodes, parent) : null,
    });
  };
  element('musicCancel').onclick = () => closeForm(true);
  add.onclick = () => addChoices(add, rootMenu, [], null);
  undoButton.onclick = () => {
    if (saving || !undo) return;
    const previous = undo;
    void save(nodes => nodes.splice(0, nodes.length, ...structuredClone(previous)), { undoing: true });
  };
  filter.oninput = () => {
    drag = null;
    clearDrop();
    closeForm();
    draw();
  };
  window.addEventListener('pointerdown', event => {
    if (menu && !menu.trigger.contains(event.target) && !menu.content.contains(event.target)) closeMenu();
  });
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (menu) closeMenu(true);
    else if (formAction && form.contains(event.target) && !saving) closeForm(true);
  });
  bindDrop(rootDrop, null, true);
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
