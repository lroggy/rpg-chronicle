import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import {
  AudioPlayerStatus, createAudioPlayer, createAudioResource, NoSubscriberBehavior, StreamType, type VoiceConnection,
} from '@discordjs/voice';
import OpusScript from 'opusscript';
import { AmbianceBuffer, AmbiancePeaks, ambianceChunkBytes, ambianceFrameSamples, ambianceSampleRate } from './ambiance-buffer.js';

const silenceTimeout = 5000;
const musicBitrate = 128_000;
const opusSetBitrate = 4002;
const silencePacket = Buffer.from([0xf8, 0xff, 0xfe]);

export async function ambianceChunk(request: IncomingMessage): Promise<Buffer | undefined> {
  const length = Number(request.headers['content-length']);
  if (request.headers['content-type'] !== 'application/octet-stream' ||
      length !== ambianceChunkBytes) {
    request.resume();
    return undefined;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const pcm = Buffer.concat(chunks);
  if (pcm.length === length) return pcm;
}

export type AmbianceDiagnostics = ReturnType<typeof broadcastStatus>;

function broadcastStatus(buffer: AmbianceBuffer, delay: ReturnType<typeof monitorEventLoopDelay>, peaks: AmbiancePeaks) {
  return { ...buffer.status, maxLoopDelayMs: Math.round(delay.max / 1_000_000), peaks: peaks.status };
}

export function ambiance(connection: Pick<VoiceConnection, 'subscribe'>, onChange: () => void,
  onDiagnostics?: (diagnostics: AmbianceDiagnostics) => void) {
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Stop, maxMissedFrames: 25 } });
  let live: { id: string; input: Readable; buffer: AmbianceBuffer; peaks: AmbiancePeaks;
    delay: ReturnType<typeof monitorEventLoopDelay>; timeout: NodeJS.Timeout; started: boolean } | undefined;
  let subscription: ReturnType<VoiceConnection['subscribe']>;

  function stop(id?: string) {
    if (!live || (id && live.id !== id)) return;
    const { input, buffer, delay, timeout, peaks } = live;
    live = undefined;
    clearTimeout(timeout);
    delay.disable();
    player.stop(true);
    input.destroy();
    subscription?.unsubscribe();
    subscription = undefined;
    onChange();
    onDiagnostics?.(broadcastStatus(buffer, delay, peaks));
  }
  player.on('error', () => stop());
  player.on(AudioPlayerStatus.Idle, () => stop());

  return {
    get active() { return Boolean(live); },
    get diagnostics() { return live ? broadcastStatus(live.buffer, live.delay, live.peaks) : null; },
    start() {
      if (live) throw new Error('Une diffusion est déjà en cours.');
      const id = randomUUID();
      const buffer = new AmbianceBuffer();
      const peaks = new AmbiancePeaks();
      const encoder = new OpusScript(ambianceSampleRate, 2, OpusScript.Application.AUDIO);
      try { encoder.encoderCTL(opusSetBitrate, musicBitrate); }
      catch (error) { encoder.delete(); throw error; }
      const input = new Readable({
        objectMode: true, highWaterMark: 1,
        read() {
          try {
            const pcm = buffer.read();
            peaks.observe(pcm);
            this.push(pcm ? encoder.encode(pcm, ambianceFrameSamples) : silencePacket);
          } catch (error) { this.destroy(error as Error); }
        },
        destroy(error, done) { encoder.delete(); done(error); },
      });
      const delay = monitorEventLoopDelay({ resolution: 10 });
      delay.enable();
      live = { id, input, buffer, delay, peaks, started: false, timeout: setTimeout(() => stop(id), silenceTimeout).unref() };
      try {
        subscription = connection.subscribe(player);
        if (!subscription) throw new Error('La connexion vocale ne permet pas la diffusion.');
        onChange();
        return id;
      } catch (error) {
        stop(id);
        throw error;
      }
    },
    stop,
    append(id: string, chunk: Buffer) {
      if (!live || id !== live.id) throw new Error('La diffusion a pris fin.');
      if (chunk.length !== ambianceChunkBytes) throw new Error('Bloc audio invalide.');
      try { live.buffer.append(chunk); }
      catch (error) {
        stop(id);
        throw error;
      }
      live.timeout.refresh();
      if (!live.started && live.buffer.ready) {
        live.started = true;
        try { player.play(createAudioResource(live.input, { inputType: StreamType.Opus })); }
        catch (error) { stop(id); throw error; }
      }
    },
  };
}
