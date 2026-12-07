const startButton = document.getElementById('broadcastStart');
const stopButton = document.getElementById('broadcastStop');
const status = document.getElementById('broadcastStatus');
const diagnostics = document.getElementById('broadcastDiagnostics');
const error = document.getElementById('broadcastError');
const supported = window.ambianceDesktop && navigator.mediaDevices?.getDisplayMedia && window.AudioWorkletNode;
let target = null;
let selecting = false;
let broadcast = null;

function render() {
  startButton.disabled = !supported || !target?.ready || selecting || Boolean(broadcast);
  stopButton.hidden = !broadcast;
  const diffusion = broadcast && target?.diffusion;
  const buffering = diffusion?.phase === 'buffering';
  const destination = broadcast ? (buffering
    ? (diffusion.underruns ? 'Reconstitution de la réserve · ' : 'Préparation de la diffusion · ') + broadcast.channel
    : 'Diffusion vers ' + broadcast.channel) + ' · son local coupé' : '';
  status.textContent = broadcast ? destination :
    selecting ? 'Connexion au son de cet onglet…' :
    !supported ? 'Régie de bureau requise' :
    target?.ready ? 'Salon Discord · ' + target.channel : target?.reason || 'Fais rejoindre un salon vocal au bot depuis la régie.';
  diagnostics.textContent = diffusion ?
    'Réserve ' + (diffusion.bufferedMs / 1000).toLocaleString('fr-FR') + ' s / ' +
      (diffusion.targetMs / 1000).toLocaleString('fr-FR') + ' s · ' +
      diffusion.underruns + (diffusion.underruns > 1 ? ' épuisements' : ' épuisement') +
      ' · intervalle maximal de la boucle Node ' + diffusion.maxLoopDelayMs + ' ms' : '';
}

async function updateTarget() {
  try {
    const reply = await fetch('/ambiance/status', { signal: AbortSignal.timeout(2000) });
    if (!reply.ok) throw new Error('État de la diffusion indisponible.');
    target = await reply.json();
  } catch {
    if (!broadcast) { target = null; render(); }
    return;
  }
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
  if (active.pending >= 30) {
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
    if (!reply.ok) {
      const problem = await reply.json().catch(() => null);
      throw new Error(problem?.error || 'Le flux Discord a été interrompu.');
    }
  }).catch(problem => {
    if (broadcast === active) stop(problem.name === 'TimeoutError'
      ? 'Les blocs audio n’arrivent plus à la régie. Relance la diffusion.'
      : problem.message || 'Le flux Discord a été interrompu.');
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
      video: true,
      audio: { suppressLocalAudioPlayback: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const [video] = stream.getVideoTracks();
    const [audio] = stream.getAudioTracks();
    if (!video || !audio) throw new Error('Le navigateur intégré ne fournit pas de piste audio.');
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
