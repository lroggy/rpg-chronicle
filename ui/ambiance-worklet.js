// 100 ms of signed 16-bit stereo PCM, which the bot encodes into 20 ms Opus frames.
class AmbianceCapture extends AudioWorkletProcessor {
  block = new DataView(new ArrayBuffer(4800 * 4));
  offset = 0;

  process([channels], [[output]]) {
    const [left, right = left] = channels;
    for (let frame = 0; frame < output.length; frame++) {
      this.block.setInt16(this.offset, Math.max(-1, Math.min(1, left?.[frame] ?? 0)) * 32767, true);
      this.block.setInt16(this.offset + 2, Math.max(-1, Math.min(1, right?.[frame] ?? 0)) * 32767, true);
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
