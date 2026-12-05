import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import {
  AudioPlayerStatus, createAudioPlayer, createAudioResource, NoSubscriberBehavior, StreamType, type VoiceConnection,
} from '@discordjs/voice';

const chunkBytes = 4800 * 2 * 2;
const maxBuffered = 192 * 1024;
const silenceTimeout = 5000;
const musicBitrate = 128_000;

export async function ambianceChunk(request: IncomingMessage): Promise<Buffer | undefined> {
  const length = Number(request.headers['content-length']);
  if (request.headers['content-type'] !== 'application/octet-stream' ||
      length !== chunkBytes) {
    request.resume();
    return undefined;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks, length);
}

export function ambiance(connection: Pick<VoiceConnection, 'subscribe'>, onChange: () => void) {
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Stop, maxMissedFrames: 25 } });
  let live: { id: string; input: PassThrough; timeout: NodeJS.Timeout } | undefined;
  let subscription: ReturnType<VoiceConnection['subscribe']>;

  function stop(id?: string) {
    if (!live || (id && live.id !== id)) return;
    const { input, timeout } = live;
    live = undefined;
    clearTimeout(timeout);
    player.stop(true);
    input.destroy();
    subscription?.unsubscribe();
    subscription = undefined;
    onChange();
  }
  player.on('error', () => stop());
  player.on(AudioPlayerStatus.Idle, () => stop());

  return {
    get active() { return Boolean(live); },
    start() {
      if (live) throw new Error('Une diffusion est déjà en cours.');
      const id = randomUUID();
      const input = new PassThrough({ highWaterMark: maxBuffered });
      live = { id, input, timeout: setTimeout(() => stop(id), silenceTimeout).unref() };
      try {
        subscription = connection.subscribe(player);
        if (!subscription) throw new Error('La connexion vocale ne permet pas la diffusion.');
        const resource = createAudioResource(input, { inputType: StreamType.Raw });
        resource.encoder?.setBitrate(musicBitrate);
        player.play(resource);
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
      if (chunk.length !== chunkBytes) throw new Error('Bloc audio invalide.');
      if (live.input.writableLength + live.input.readableLength + chunk.length > maxBuffered) {
        stop(id);
        throw new Error('Le flux audio a pris trop de retard.');
      }
      live.timeout.refresh();
      live.input.write(chunk);
    },
  };
}
