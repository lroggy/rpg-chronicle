const desktop = window.ambianceDesktop;
const address = document.getElementById('desktopAddress');
const error = document.getElementById('desktopError');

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
