const el=id=>document.getElementById(id);
function youtubeVideoId(value){
  const url=new URL(value);
  if(url.protocol!=='https:'||url.port||url.username||url.password)throw Error('Utilise une URL YouTube en HTTPS.');
  const path=url.pathname.split('/').filter(Boolean);
  let id;
  if(url.hostname==='youtu.be'&&path.length===1)id=path[0];
  if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(url.hostname)){
    if(url.pathname==='/watch')id=url.searchParams.get('v');
    else if(path.length===2&&['shorts','live','embed'].includes(path[0]))id=path[1];
  }
  if(!id||!/^[-_a-zA-Z0-9]{11}$/.test(id))throw Error('Cette URL ne désigne pas une vidéo YouTube.');
  return id;
}
el('videoForm').onsubmit=event=>{
  event.preventDefault();
  el('videoError').textContent='';
  try{
    const id=youtubeVideoId(el('videoUrl').value.trim());
    const player=el('player');
    player.src='https://www.youtube.com/embed/'+id+'?autoplay=1';
    player.hidden=false;
    el('openYouTube').href='https://www.youtube.com/watch?v='+id;
    el('openYouTube').hidden=el('stopVideo').hidden=false;
  }catch(error){el('videoError').textContent=error.message}
};
el('stopVideo').onclick=()=>{
  const player=el('player');
  player.removeAttribute('src');
  player.hidden=el('openYouTube').hidden=el('stopVideo').hidden=true;
};
async function api(route,method='GET'){
  const response=await fetch(route,{method});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Connexion YouTube indisponible.');
  return result;
}
async function accountStatus(){
  try{
    const {configured,account}=await api('/youtube/account');
    el('accountStatus').textContent=account?'Compte autorisé'+(account.channel?' · '+account.channel:''):
      configured?'Aucun compte autorisé.':'Client OAuth à configurer pour autoriser un compte.';
    el('connect').hidden=!configured||!!account;
    el('disconnect').hidden=!account;
  }catch(error){el('accountStatus').textContent='';el('accountError').textContent=error.message}
}
el('connect').onclick=async()=>{
  el('connect').disabled=true;
  try{location.assign((await api('/youtube/authorize','POST')).url)}
  catch(error){el('accountError').textContent=error.message;el('connect').disabled=false}
};
el('disconnect').onclick=async()=>{
  el('accountError').textContent='';
  try{await api('/youtube/disconnect','POST');await accountStatus()}
  catch(error){el('accountError').textContent=error.message}
};
const feedback=new URLSearchParams(location.search).get('youtube');
const messages={expired:'La demande d’autorisation a expiré. Réessaie.',cancelled:'Connexion Google annulée.',
  failed:'La connexion YouTube a échoué. Vérifie le client OAuth et l’activation de YouTube Data API.'};
if(feedback){
  el('accountError').textContent=Object.hasOwn(messages,feedback)?messages[feedback]:'';
  el('youtubeAccount').open=true;
  history.replaceState(null,'','/#ambiance');
}
void accountStatus();

const startButton = document.getElementById('broadcastStart');
const stopButton = document.getElementById('broadcastStop');
const status = document.getElementById('broadcastStatus');
const error = document.getElementById('broadcastError');
const supported = navigator.mediaDevices?.getDisplayMedia && window.AudioWorkletNode;
let target = null;
let selecting = false;
let broadcast = null;

function render() {
  startButton.disabled = !supported || !target?.ready || selecting || Boolean(broadcast);
  stopButton.hidden = !broadcast;
  status.textContent = broadcast ? 'Diffusion vers ' + broadcast.channel + ' · son local coupé' :
    selecting ? 'Choisis l’onglet à partager dans le navigateur.' :
    !supported ? 'La capture audio d’onglet est indisponible dans ce navigateur.' :
    target?.ready ? 'Salon Discord · ' + target.channel : 'Fais rejoindre un salon vocal au bot depuis la régie.';
}

async function updateTarget() {
  try {
    const reply = await fetch('/ambiance/status', { signal: AbortSignal.timeout(2000) });
    target = reply.ok ? await reply.json() : null;
  } catch { target = null; }
  if (broadcast && (!target?.ready || target.session !== broadcast.session)) {
    stop('Le bot a quitté le salon ou la connexion a été interrompue.');
  } else render();
}

function stop(message = '') {
  const active = broadcast;
  broadcast = null;
  if (active) {
    active.abort.abort();
    active.processor.port.onmessage = null;
    void active.context.close().catch(() => {});
    active.stream.getTracks().forEach(track => track.stop());
    void fetch('/ambiance/stop?id=' + active.id, { method: 'POST', keepalive: true }).catch(() => {});
  }
  error.textContent = message;
  render();
}

function send(active, chunk) {
  if (broadcast !== active) return;
  if (active.pending >= 8) {
    stop('Le navigateur envoie le son trop lentement. Relance la diffusion.');
    return;
  }
  active.pending++;
  active.queue = active.queue.then(async () => {
    if (broadcast !== active) return;
    const reply = await fetch('/ambiance/chunk?id=' + active.id, {
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: chunk,
      signal: AbortSignal.any([active.abort.signal, AbortSignal.timeout(2500)]),
    });
    if (!reply.ok) throw new Error('Le flux Discord a été interrompu.');
  }).catch(() => {
    if (broadcast === active) stop('Le flux Discord a été interrompu.');
  }).finally(() => { active.pending--; });
}

startButton.onclick = async () => {
  if (!target?.ready || selecting || broadcast) return;
  const { session, channel } = target;
  let stream;
  let context;
  selecting = true;
  error.textContent = '';
  render();
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser' },
      audio: { suppressLocalAudioPlayback: true, restrictOwnAudio: false },
      preferCurrentTab: true, systemAudio: 'exclude', monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude',
    });
    const [video] = stream.getVideoTracks();
    const [audio] = stream.getAudioTracks();
    if (video?.getSettings().displaySurface !== 'browser' || !audio) {
      throw new Error('Sélectionne un onglet et coche le partage de l’audio.');
    }
    if (audio.getSettings().suppressLocalAudioPlayback !== true) {
      throw new Error('Le navigateur n’a pas coupé le son local. Réessaie dans Chrome ou Edge à jour.');
    }
    context = new AudioContext({ sampleRate: 48000 });
    await context.audioWorklet.addModule('/ambiance-worklet.js');
    const source = context.createMediaStreamSource(new MediaStream([audio]));
    const processor = new AudioWorkletNode(context, 'ambiance-capture');
    const reply = await fetch('/ambiance/start?session=' + session, {
      method: 'POST', signal: AbortSignal.timeout(2500),
    });
    const result = await reply.json();
    if (!reply.ok) throw new Error(result.error);
    const active = { id: result.id, session, channel, stream, context, processor, abort: new AbortController(),
      pending: 0, queue: Promise.resolve() };
    broadcast = active;
    for (const track of [audio, video]) {
      track.onended = () => { if (broadcast === active) stop(); };
      if (track.readyState === 'ended') throw new Error('Le partage de l’onglet a pris fin.');
    }
    processor.port.onmessage = event => send(active, event.data);
    processor.onprocessorerror = () => { if (broadcast === active) stop('La capture audio a été interrompue.'); };
    source.connect(processor).connect(context.destination);
    await context.resume();
  } catch (problem) {
    stream?.getTracks().forEach(track => track.stop());
    if (!broadcast && context) void context.close().catch(() => {});
    stop(problem.name === 'NotAllowedError' ? 'Partage de l’onglet annulé.' :
      problem.message || 'Impossible de démarrer la diffusion.');
  } finally {
    selecting = false;
    render();
  }
};

stopButton.onclick = () => stop();
window.addEventListener('pagehide', () => stop());
if (supported) {
  void updateTarget();
  setInterval(updateTarget, 2500);
} else render();
