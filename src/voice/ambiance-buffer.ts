export const ambianceSampleRate = 48_000;
export const ambianceFrameSamples = 960;
const frameMs = 20;
const frameBytes = ambianceFrameSamples * 2 * 2;
const framesPerChunk = 5;
export const ambianceChunkBytes = frameBytes * framesPerChunk;
const reserveFrames = 1500 / frameMs;
const maxFrames = 4500 / frameMs;
const fadeFrames = 200 / frameMs;

export class AmbianceBuffer {
  private readonly chunks: Buffer[] = [];
  private offset = 0;
  private frames = 0;
  private buffering = true;
  private gain = 0;
  private underruns = 0;

  get ready() { return this.frames >= reserveFrames; }

  get status() {
    return {
      phase: this.buffering ? 'buffering' as const : 'playing' as const,
      bufferedMs: this.frames * frameMs,
      targetMs: reserveFrames * frameMs,
      underruns: this.underruns,
    };
  }

  append(chunk: Buffer) {
    if (chunk.length !== ambianceChunkBytes) throw new Error('Bloc audio invalide.');
    if (this.frames + framesPerChunk > maxFrames) throw new Error('Le flux audio a pris trop de retard.');
    this.chunks.push(chunk);
    this.frames += framesPerChunk;
  }

  read(): Buffer | undefined {
    if (this.buffering && !this.ready) return;
    this.buffering = false;
    const chunk = this.chunks[0];
    const pcm = chunk.subarray(this.offset, this.offset + frameBytes);
    this.offset += frameBytes;
    if (this.offset === chunk.length) {
      this.chunks.shift();
      this.offset = 0;
    }

    this.frames--;
    const startGain = this.gain;
    const endGain = Math.min(1, this.gain + 1 / fadeFrames, this.frames / fadeFrames);
    this.gain = endGain;
    if (!this.frames) {
      this.buffering = true;
      this.underruns++;
    }
    if (startGain === 1 && endGain === 1) return pcm;

    const output = Buffer.allocUnsafe(frameBytes);
    for (let frame = 0; frame < ambianceFrameSamples; frame++) {
      const gain = startGain + (endGain - startGain) * frame / (ambianceFrameSamples - 1);
      const i = frame * 4;
      output.writeInt16LE(Math.round(pcm.readInt16LE(i) * gain), i);
      output.writeInt16LE(Math.round(pcm.readInt16LE(i + 2) * gain), i + 2);
    }
    return output;
  }
}
