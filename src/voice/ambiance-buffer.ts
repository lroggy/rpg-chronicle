export const ambianceSampleRate = 48_000;
export const ambianceFrameSamples = 960;
const frameMs = 20;
const frameBytes = ambianceFrameSamples * 2 * 2;
const framesPerChunk = 5;
export const ambianceChunkBytes = frameBytes * framesPerChunk;
const reserveFrames = 1500 / frameMs;
const maxFrames = 4500 / frameMs;
const fadeFrames = 200 / frameMs;
const peakWindowFrames = 3000 / frameMs;
const nearFullScale = Math.ceil(32768 * 10 ** (-1 / 20));

function dbfs(peak: number) {
  return peak ? Math.round(200 * Math.log10(peak / 32768)) / 10 : null;
}

export class AmbiancePeaks {
  private readonly recent = new Uint16Array(peakWindowFrames);
  private cursor = 0;
  private peak = 0;
  private maximumAt: string | null = null;
  private nearFullScaleFrames = 0;
  private fullScaleSamples = 0;
  private lastNearFullScaleAt: string | null = null;

  observe(pcm?: Buffer) {
    let peak = 0;
    if (pcm) {
      for (let i = 0; i < pcm.length; i += 2) {
        const sample = Math.abs(pcm.readInt16LE(i));
        peak = Math.max(peak, sample);
        if (sample >= 32767) this.fullScaleSamples++;
      }
    }
    const at = peak > this.peak || peak >= nearFullScale ? new Date().toISOString() : null;
    if (peak >= nearFullScale) {
      this.nearFullScaleFrames++;
      this.lastNearFullScaleAt = at;
    }
    if (peak > this.peak) {
      this.peak = peak;
      this.maximumAt = at;
    }
    this.recent[this.cursor] = peak;
    this.cursor = (this.cursor + 1) % this.recent.length;
  }

  get status() {
    return { recentDbfs: dbfs(Math.max(...this.recent)), maximumDbfs: dbfs(this.peak), maximumAt: this.maximumAt,
      nearFullScaleFrames: this.nearFullScaleFrames, fullScaleSamples: this.fullScaleSamples,
      lastNearFullScaleAt: this.lastNearFullScaleAt };
  }
}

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
