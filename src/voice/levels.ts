import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import OpusScript from 'opusscript';

const sampleRate = 48000;
const windowSamples = 960;
const maxPending = 160;
const silence = Buffer.from([0xf8, 0xff, 0xfe]);
type Sample = { id: string; opus: Uint8Array; at: number; revision: number };
type Result = Omit<Sample, 'opus'> & { durationMs: number };
type Activity = { activityMs: number; at: number; revision: number };

function aboveThresholdMs(pcm: Buffer, thresholdSquared: number) {
  const samples = pcm.length / 2;
  let detected = 0;
  for (let start = 0; start < samples; start += windowSamples) {
    const end = Math.min(start + windowSamples, samples);
    let squares = 0;
    for (let index = start; index < end; index++) {
      const sample = pcm.readInt16LE(index * 2);
      squares += sample * sample;
    }
    if (squares >= thresholdSquared * (end - start)) detected += end - start;
  }
  return detected * 1000 / sampleRate;
}

if (!isMainThread && parentPort) {
  const port = parentPort;
  const thresholdSquared = (32768 * 10 ** (Number(workerData) / 20)) ** 2;
  const decoders = new Map<string, OpusScript>();
  port.on('message', ({ id, opus, at, revision }: Sample) => {
    let durationMs = 0;
    try {
      let decoder = decoders.get(id);
      if (!decoder) {
        decoder = new OpusScript(sampleRate, 1, OpusScript.Application.VOIP);
        decoders.set(id, decoder);
      }
      durationMs = aboveThresholdMs(decoder.decode(Buffer.from(opus)), thresholdSquared);
    } catch { /* An unreadable packet has no level measurement. */ }
    port.postMessage({ id, at, revision, durationMs } satisfies Result);
  });
}

export function startLevelMeter(thresholdDb: number) {
  const worker = new Worker(new URL(import.meta.url), { workerData: thresholdDb, execArgv: [] });
  const activity = new Map<string, Activity>();
  let pending = 0;
  let available = true;
  worker.on('message', ({ id, at, revision, durationMs }: Result) => {
    pending--;
    if (durationMs <= 0) return;
    const previous = activity.get(id);
    activity.set(id, { activityMs: (previous?.activityMs ?? 0) + durationMs, at, revision });
  });
  const unavailable = () => { available = false; };
  worker.on('error', unavailable);
  worker.on('exit', unavailable);

  return {
    get available() { return available; },
    get(id: string) { return activity.get(id); },
    observe(id: string, opus: Buffer, at: number, revision: number) {
      if (!available || pending >= maxPending || opus.equals(silence)) return;
      try {
        worker.postMessage({ id, opus, at, revision } satisfies Sample);
        pending++;
      } catch { unavailable(); }
    },
    close() {
      available = false;
      return worker.terminate();
    },
  };
}
