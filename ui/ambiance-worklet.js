// 100 ms of signed 16-bit stereo PCM, which the bot encodes into 20 ms Opus frames.
class AmbianceCapture extends AudioWorkletProcessor {
  block = new DataView(new ArrayBuffer(4800 * 4));
  offset = 0;

  constructor(options) {
    super();
    this.transition = options.processorOptions?.hold ?? null;
    this.gain = this.transition === null ? 1 : 0;
    this.remaining = 0;
    this.port.onmessage = ({ data }) => {
      if (data.action === 'hold') {
        this.transition = data.id;
        this.waitForSound = false;
        if (this.gain === 0) {
          this.remaining = 0;
          this.port.postMessage({ held: data.id });
        } else this.ramp(0, data.duration);
      } else if (data.action === 'release' && data.id === this.transition) {
        this.transition = null;
        this.waitForSound = true;
        this.releaseDuration = data.duration;
      }
    };
  }

  ramp(target, duration) {
    this.target = target;
    this.remaining = Math.max(1, Math.round(duration * 48));
    this.increment = (target - this.gain) / this.remaining;
  }

  process([channels], [[output]]) {
    const [left, right = left] = channels;
    for (let frame = 0; frame < output.length; frame++) {
      const l = left?.[frame] ?? 0, r = right?.[frame] ?? 0;
      if (this.waitForSound && Math.max(Math.abs(l), Math.abs(r)) >= .001) {
        this.waitForSound = false;
        this.ramp(1, this.releaseDuration);
      }
      this.block.setInt16(this.offset, Math.max(-1, Math.min(1, l * this.gain)) * 32767, true);
      this.block.setInt16(this.offset + 2, Math.max(-1, Math.min(1, r * this.gain)) * 32767, true);
      if (this.remaining > 0) {
        this.gain += this.increment;
        if (--this.remaining === 0) {
          this.gain = this.target;
          if (this.gain === 0 && this.transition !== null) this.port.postMessage({ held: this.transition });
        }
      }
      this.offset += 4;
      if (this.offset === this.block.byteLength) {
        const { buffer } = this.block;
        this.port.postMessage(buffer, [buffer]);
        this.block = new DataView(new ArrayBuffer(4800 * 4));
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('ambiance-capture', AmbianceCapture);
