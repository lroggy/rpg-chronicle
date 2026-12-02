import { closeSync, openSync, readSync, readdirSync, renameSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import OpusScript from 'opusscript';

function read(fd: number, buf: Buffer) {
  let n = 0;
  while (n < buf.length) {
    const count = readSync(fd, buf, n, buf.length - n, null);
    if (!count) break;
    n += count;
  }
  return n;
}

function write(fd: number, buf: Buffer, position: number) {
  let n = 0;
  while (n < buf.length) n += writeSync(fd, buf, n, buf.length - n, position + n);
}

export function exportTrack(file: string, target: string) {
  const decoder = new OpusScript(48000, 1, OpusScript.Application.VOIP);
  const input = openSync(file, 'r');
  const temp = target + '.' + randomUUID() + '.partial';
  let output: number | undefined;
  let end = 0;
  let partial = false;
  try {
    output = openSync(temp, 'w');
    const header = Buffer.alloc(6);
    while (true) {
      const n = read(input, header);
      if (!n) break;
      if (n !== 6) { partial = true; break; }
      const payload = Buffer.alloc(header.readUInt16LE(4));
      if (read(input, payload) !== payload.length) { partial = true; break; }
      const pcm = decoder.decode(payload);
      const arrival = header.readUInt32LE() * 96;
      // Preserve silence between bursts. Absorb small variations in packet delivery.
      const offset = end && Math.abs(arrival - end) < 3840 ? end : Math.max(end, arrival);
      if (offset + pcm.length > 0xffffffff - 36) throw new Error('Limite WAV de 4 Gio dépassée');
      write(output, pcm, 44 + offset);
      end = offset + pcm.length;
    }
    const wav = Buffer.alloc(44);
    wav.write('RIFF'); wav.writeUInt32LE(end + 36, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(48000, 24); wav.writeUInt32LE(96000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36);
    wav.writeUInt32LE(end, 40);
    write(output, wav, 0);
  } finally {
    closeSync(input);
    if (output !== undefined) closeSync(output);
    decoder.delete();
  }
  renameSync(temp, target);
  return { partial, bytes: end };
}

export function exportSession(dir: string) {
  const files = readdirSync(dir).filter(name => /^\d{17,20}\.packets$/.test(name));
  if (!files.length) throw new Error('Aucune piste à exporter');
  for (const file of files) {
    const result = exportTrack(join(dir, file), join(dir, file.replace('.packets', '.wav')));
    console.log(file, result.partial ? 'fin incomplète ignorée' : 'exporté', result.bytes, 'octets PCM');
  }
}
